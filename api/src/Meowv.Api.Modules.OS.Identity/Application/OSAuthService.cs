using System.Globalization;
using System.Net.Mail;
using System.Security.Cryptography;

namespace Meowv.Api.Modules.OS.Identity.Application;

public sealed class OSAuthService(
    IOSStore store,
    IOSClock clock,
    IOSEmailSender emailSender,
    OSCodeSecrets secrets)
{
    public const int CodeSeconds = 300;
    public const int ResendSeconds = 60;
    public static readonly TimeSpan SessionDuration = TimeSpan.FromDays(30);

    public async Task<OSAccountResult<OSEmailChallengeResponse>> IssueAsync(
        string? input, Guid? userId, CancellationToken cancellationToken)
    {
        var email = (input ?? string.Empty).Trim().ToLowerInvariant();
        if (userId is { } id)
        {
            var user = await store.FindUserByIdAsync(id, cancellationToken);
            if (user is null)
                return OSAccountResult<OSEmailChallengeResponse>.Failure(OSErrorCodes.Unauthorized, "请重新登录。");
            email = user.Email;
        }

        if (email.Length > 254 || !MailAddress.TryCreate(email, out var address) || address.Address != email)
            return OSAccountResult<OSEmailChallengeResponse>.Failure(OSErrorCodes.Validation, "请输入有效的邮箱地址。");

        if (!emailSender.IsConfigured)
            return OSAccountResult<OSEmailChallengeResponse>.Failure("email_delivery_failed", "邮件服务暂不可用，请稍后重试。");

        var now = clock.UtcNow;
        var challengeId = Guid.CreateVersion7();
        var code = RandomNumberGenerator.GetInt32(1_000_000).ToString("D6", CultureInfo.InvariantCulture);
        var challenge = new OSLoginChallenge(challengeId, email, userId is null ? "login" : "delete",
            userId, secrets.CodeHash(challengeId, code), now, now.AddSeconds(CodeSeconds));
        if (!await store.ReserveChallengeAsync(challenge, cancellationToken))
            return OSAccountResult<OSEmailChallengeResponse>.Failure(OSErrorCodes.Throttled, "请稍后重发验证码。");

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
            return OSAccountResult<OSEmailChallengeResponse>.Failure("email_delivery_failed", "验证码未能发送，请稍后重试。");

        var elapsed = (int)Math.Max(0, (clock.UtcNow - now).TotalSeconds);
        return OSAccountResult<OSEmailChallengeResponse>.Success(
            new OSEmailChallengeResponse(challengeId, Math.Max(0, CodeSeconds - elapsed), Math.Max(0, ResendSeconds - elapsed)));
    }

    public async Task<OSChallengeResult?> VerifyAsync(OSEmailVerificationRequest request, Guid? userId,
        CancellationToken cancellationToken)
    {
        if (request.ChallengeId == Guid.Empty || request.Code is not { Length: 6 } code ||
            code.Any(character => character is < '0' or > '9')) return null;

        var token = userId is null ? Convert.ToHexString(RandomNumberGenerator.GetBytes(32)) : null;
        var now = clock.UtcNow;
        return await store.ConsumeChallengeAsync(request.ChallengeId, userId, secrets.CodeHash(request.ChallengeId, code),
            token, token is null ? null : OSCodeSecrets.SessionHash(token), now, now.Add(SessionDuration), cancellationToken);
    }
}