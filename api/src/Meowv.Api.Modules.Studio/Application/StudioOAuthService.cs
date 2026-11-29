using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Application;

public sealed class StudioOAuthService(IEnumerable<IStudioOAuthProvider> providers, StudioOAuthAttempts attempts,
    StudioOptions options, IStudioClock clock, IStudioStore users, IStudioIdentityStore identities, StudioAuthService auth)
{
    private string? PublicRoot =>
        Uri.TryCreate(options.PublicBaseUrl, UriKind.Absolute, out var url) &&
        (url.Scheme == Uri.UriSchemeHttps || url.Scheme == Uri.UriSchemeHttp && url.IsLoopback) &&
        url.UserInfo.Length == 0 && url.Query.Length == 0 && url.Fragment.Length == 0 && url.AbsolutePath == "/"
            ? url.GetLeftPart(UriPartial.Authority)
            : null;

    public string[] Providers() =>
        PublicRoot is null ? [] : providers.Where(item => item.Enabled).Select(item => item.Name).ToArray();

    public StudioOAuthStartResponse? Start(string name, Guid? owner, string? session) =>
        PublicRoot is { } root && providers.FirstOrDefault(item => item.Enabled && item.Name == name) is { } provider
            ? attempts.Start(provider, root + "/api/studio/auth/external/" + provider.Name + "/callback", owner, session)
            : null;

    public async Task<string?> CallbackAsync(string name, string? state, string? code)
    {
        if (PublicRoot is not { } root) return null;
        var destination = root + "/oauth-return";
        if (providers.FirstOrDefault(item => item.Enabled && item.Name == name) is not { } provider ||
            attempts.BeginCallback(state, name) is not { } pending) return destination;

        StudioOAuthIdentity? identity = null;
        var status = code is null ? "oauth_cancelled" : "oauth_failed";
        if (code is { Length: > 0 and <= 2048 })
            try
            {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
                identity = await provider.ExchangeAsync(pending.Callback, code, pending.Verifier, timeout.Token);
                if (!string.IsNullOrWhiteSpace(identity.Subject) && identity.Subject.Length <= 255) status = "ready";
            }
            catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException or
                                          InvalidOperationException or KeyNotFoundException or FormatException)
            {
                // Provider response data and credentials are never returned to the browser.
            }

        attempts.FinishCallback(state!, identity, status);
        return destination + "?state=" + Uri.EscapeDataString(state!);
    }

    public async Task<StudioAccountResult<StudioAuthSession?>> CompleteAsync(StudioOAuthFinishRequest request,
        Guid? owner, string? session, string? agent, CancellationToken cancellationToken)
    {
        var (status, provider, identity) = attempts.Take(request.State, request.Proof, owner, session);
        if (status != "ready" || provider is null || identity is null)
            return Fail(status, status == "oauth_cancelled" ? "第三方授权已取消。" : "授权失效或未完成，请重新发起登录。");

        if (owner is { } linkedOwner)
            return await identities.LinkVerifiedSubjectAsync(linkedOwner, provider, identity.Subject, clock.UtcNow, cancellationToken)
                ? StudioAccountResult<StudioAuthSession?>.Success(null)
                : Fail(StudioErrorCodes.Conflict, "该渠道身份已有绑定，请检查当前账号。");

        var user = await FindLinkedUserAsync(provider, identity.Subject, cancellationToken);
        if (user is null)
        {
            if (!options.RegistrationEnabled) return Fail(StudioErrorCodes.RegistrationDisabled, "当前未开放新账号注册，请先登录已有账号绑定。");
            if (identity.VerifiedEmail is not { } candidate || StudioAccountRules.ValidateEmail(candidate) is not null)
                return Fail("oauth_email_required", "该渠道未提供已验证邮箱，请先登录已有账号绑定。");
            var email = StudioAccountRules.NormaliseEmail(candidate);
            if (await users.EmailExistsAsync(email, cancellationToken))
                return Fail(StudioErrorCodes.Conflict, "邮箱已有账号，请先登录原账号再绑定。");

            var name = "user-" + Guid.NewGuid().ToString("N")[..10];
            var now = clock.UtcNow;
            var created = new StudioUser
            {
                Username = name, UsernameLower = name, Email = email,
                EmailVerified = true, EmailVerifiedAt = now, CreatedAt = now, UpdatedAt = now
            };
            user = await identities.CreateAccountAsync(created, provider, identity.Subject, cancellationToken)
                ? created
                : await FindLinkedUserAsync(provider, identity.Subject, cancellationToken);
        }

        return user is null
            ? Fail(StudioErrorCodes.Conflict, "暂时无法创建账号，请重新尝试或登录已有账号。")
            : StudioAccountResult<StudioAuthSession?>.Success(await auth.CreateExternalSessionAsync(user, agent, cancellationToken));
    }

    private async Task<StudioUser?> FindLinkedUserAsync(string provider, string subject, CancellationToken token)
    {
        var owner = await identities.FindOwnerAsync(provider, subject, token);
        return owner is { } id ? await users.FindUserByIdAsync(id, token) : null;
    }

    private static StudioAccountResult<StudioAuthSession?> Fail(string code, string message) =>
        StudioAccountResult<StudioAuthSession?>.Failure(code, message);
}
