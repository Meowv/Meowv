using System.Globalization;
using System.Net.Mail;
using System.Security.Cryptography;

namespace Meowv.Api.Identity.Verification;

internal sealed class IdentityService(
    IIdentityStore store,
    TimeProvider clock,
    IEmailSender emailSender,
    CodeSecrets secrets)
{
    public const int CodeSeconds = 300;
    public const int ResendSeconds = 60;
    public static readonly TimeSpan SessionDuration = TimeSpan.FromDays(30);

    public async Task<OperationResult<EmailChallengeResponse>> IssueAsync(
        string? input, Guid? userId, CancellationToken cancellationToken)
    {
        var email = (input ?? string.Empty).Trim().ToLowerInvariant();
        if (userId is { } id)
        {
            var user = await store.FindUserByIdAsync(id, cancellationToken);
            if (user is null)
                return OperationResult<EmailChallengeResponse>.Failure(IdentityErrors.Unauthorized, "请重新登录。");
            email = user.Email;
        }

        if (email.Length > 254 || !MailAddress.TryCreate(email, out var address) || address.Address != email)
            return OperationResult<EmailChallengeResponse>.Failure(IdentityErrors.Validation, "请输入有效的邮箱地址。");

        if (!emailSender.IsConfigured)
            return OperationResult<EmailChallengeResponse>.Failure(IdentityErrors.EmailDeliveryFailed, "邮件服务暂不可用，请稍后重试。");

        var now = clock.GetUtcNow();
        var challengeId = Guid.CreateVersion7();
        var code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", CultureInfo.InvariantCulture);
        var challenge = new LoginChallenge(challengeId, email, userId is null ? "login" : "delete",
            userId, secrets.CodeHash(challengeId, code), now, now.AddSeconds(CodeSeconds));
        if (!await store.ReserveChallengeAsync(challenge, cancellationToken))
            return OperationResult<EmailChallengeResponse>.Failure(IdentityErrors.Throttled, "请稍后重发验证码。");

        using var send = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        send.CancelAfter(TimeSpan.FromSeconds(12));
        var sent = false;
        try
        {
            await emailSender.SendCodeAsync(email, code, userId is not null, send.Token);
            sent = true;
        }
        catch (Exception exception) when (exception is SmtpException or OperationCanceledException or IOException)
        {
            // SMTP 异常可能包含邮箱或响应正文，保留状态供统计。
        }

        if (!await store.FinishDeliveryAsync(challenge, sent, CancellationToken.None) || !sent)
            return OperationResult<EmailChallengeResponse>.Failure(IdentityErrors.EmailDeliveryFailed, "验证码未能发送，请稍后重试。");

        var elapsed = (int)Math.Max(0, (clock.GetUtcNow() - now).TotalSeconds);
        return OperationResult<EmailChallengeResponse>.Success(
            new EmailChallengeResponse(challengeId, Math.Max(0, CodeSeconds - elapsed), Math.Max(0, ResendSeconds - elapsed)));
    }

    public async Task<ChallengeResult?> VerifyAsync(EmailVerificationRequest request, Guid? userId,
        CancellationToken cancellationToken)
    {
        if (request.ChallengeId == Guid.Empty || request.Code is not { Length: 6 } code ||
            code.Any(character => character is < '0' or > '9')) return null;

        var token = userId is null ? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)) : null;
        var now = clock.GetUtcNow();
        return await store.ConsumeChallengeAsync(request.ChallengeId, userId, secrets.CodeHash(request.ChallengeId, code),
            token, token is null ? null : CodeSecrets.SessionHash(token), now, now.Add(SessionDuration), cancellationToken);
    }
}
