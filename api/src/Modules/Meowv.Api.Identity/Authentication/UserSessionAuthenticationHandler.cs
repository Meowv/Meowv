using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Identity.Authentication;

/// <summary>
///     平台用户 Cookie 会话认证。Cookie 仅保存不透明令牌，服务端以哈希索引会话；
///     <see cref="UserAuthorization.SwitchHeader" /> 只用于识别账户切换，不是凭据。
/// </summary>
internal sealed class UserSessionAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IIdentityStore store,
    IdentityInitialization initialization,
    TimeProvider clock) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!initialization.State.CanServe()) return AuthenticateResult.Fail(new UserSessionUnavailableException());
        if (!Request.Cookies.TryGetValue(UserAuthorization.CookieName(Context), out var token) || token.Length != 64)
            return AuthenticateResult.NoResult();

        var hash = CodeSecrets.SessionHash(token);
        Guid? userId;
        try
        {
            userId = await store.FindSessionUserAsync(hash, clock.GetUtcNow(), Context.RequestAborted);
        }
        catch (Exception error) when (error is SqliteException or ApiDatabaseSchemaException or InvalidOperationException)
        {
            return AuthenticateResult.Fail(new UserSessionUnavailableException());
        }

        if (userId is null) return AuthenticateResult.Fail("session_revoked");
        if (Request.Headers.TryGetValue(UserAuthorization.SwitchHeader, out var expectedUser) &&
            (expectedUser.Count != 1 || expectedUser[0] != userId.Value.ToString("D")))
            return AuthenticateResult.Fail("session_changed");

        var identity = new ClaimsIdentity(Scheme.Name);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, userId.Value.ToString("D")));
        identity.AddClaim(new Claim(UserAuthorization.SessionClaim, hash));
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}