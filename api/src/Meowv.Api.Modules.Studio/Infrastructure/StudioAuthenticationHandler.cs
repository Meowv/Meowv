using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IStudioStore store,
    IStudioClock clock) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Cookies.TryGetValue(StudioPolicies.Cookie, out var token) || token.Length != 64)
            return AuthenticateResult.NoResult();

        var hash = StudioCodeSecrets.SessionHash(token);
        var userId = await store.FindSessionUserAsync(hash, clock.UtcNow, Context.RequestAborted);
        if (userId is null) return AuthenticateResult.Fail("session_revoked");
        if (Request.Headers.TryGetValue("X-Studio-User", out var expectedUser) &&
            (expectedUser.Count != 1 || expectedUser[0] != userId.Value.ToString("D")))
            return AuthenticateResult.Fail("session_changed");

        var identity = new ClaimsIdentity(Scheme.Name);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, userId.Value.ToString("D")));
        identity.AddClaim(new Claim(StudioPolicies.SessionHashClaim, hash));
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name));
    }
}