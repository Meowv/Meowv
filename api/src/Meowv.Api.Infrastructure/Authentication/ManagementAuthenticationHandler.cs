using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;

namespace Meowv.Api.Infrastructure.Authentication;

internal sealed class ManagementAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IOptions<SecurityOptions> security)
    : ServiceAuthenticationHandler(options, logger, encoder, "bootstrap_unauthorized", "管理密钥无效。")
{
    protected override ApiCredential ReadCredential(HttpRequest request)
    {
        return ApiCredentials.ReadManagementToken(request);
    }

    protected override bool Verify(ApiCredential credential, out int version)
    {
        version = 0;
        var token = credential.Value;
        if (string.IsNullOrEmpty(token) || token.Length > 1024) return false;
        var provided = Encoding.UTF8.GetBytes(token);
        var expected = Encoding.UTF8.GetBytes(security.Value.BootstrapToken);
        try
        {
            return CryptographicOperations.FixedTimeEquals(provided, expected);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(provided);
            CryptographicOperations.ZeroMemory(expected);
        }
    }
}