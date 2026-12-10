using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;

namespace Meowv.Api.Infrastructure.Authentication;

internal sealed class AccessCodeAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IAccessCodeValidator codes)
    : ServiceAuthenticationHandler(options, logger, encoder, "access_code_unauthorized", "授权码无效。")
{
    protected override ApiCredential ReadCredential(HttpRequest request)
    {
        return ApiCredentials.ReadAccessCode(request);
    }

    protected override bool Verify(ApiCredential credential, out int version)
    {
        return codes.Verify(credential.Value, out version);
    }

    protected override Task HandleChallengeAsync(AuthenticationProperties properties)
    {
        Response.Headers.WWWAuthenticate = "Bearer";
        return base.HandleChallengeAsync(properties);
    }
}