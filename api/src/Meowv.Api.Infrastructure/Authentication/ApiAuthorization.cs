using System.Globalization;
using System.Security.Claims;

namespace Meowv.Api.Infrastructure.Authentication;

public static class ApiAuthorization
{
    public const string AccessCodeScheme = "ApiAccessCode";
    public const string ManagementScheme = "ApiManagement";
    public const string ManagementPolicy = "ApiManagement";
    public const string AccessCodePolicy = "ApiAccessCode";
    public const string VersionClaim = "api_access_code_version";
    public const string CorsPolicy = "api";

    public static int GetVersion(ClaimsPrincipal principal)
    {
        return int.TryParse(principal.FindFirst(VersionClaim)?.Value, NumberStyles.None, CultureInfo.InvariantCulture, out var version) ? version : 0;
    }
}