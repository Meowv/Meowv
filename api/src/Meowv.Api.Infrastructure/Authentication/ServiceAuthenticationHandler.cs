using System.Globalization;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;

namespace Meowv.Api.Infrastructure.Authentication;

internal abstract class ServiceAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    string errorCode,
    string errorMessage)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected abstract ApiCredential ReadCredential(HttpRequest request);
    protected abstract bool Verify(ApiCredential credential, out int version);

    protected sealed override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (Context.GetEndpoint()?.Metadata.GetMetadata<IAllowAnonymous>() is not null)
            return Task.FromResult(AuthenticateResult.NoResult());

        var credential = ReadCredential(Request);
        if (!credential.Present) return Task.FromResult(AuthenticateResult.NoResult());
        if (credential.State != ApiCredentialState.Valid || !Verify(credential, out var version))
            return Task.FromResult(AuthenticateResult.Fail(errorMessage));

        var identity = new ClaimsIdentity(Scheme.Name);
        identity.AddClaim(new Claim(ClaimTypes.NameIdentifier, "service"));
        if (version > 0) identity.AddClaim(new Claim(ApiAuthorization.VersionClaim, version.ToString(CultureInfo.InvariantCulture)));
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.StatusCode = StatusCodes.Status401Unauthorized;
        Response.Headers.CacheControl = "no-store";
        return ApiProblems.Create(Context, StatusCodes.Status401Unauthorized, errorCode, errorMessage).ExecuteAsync(Context);
    }
}
