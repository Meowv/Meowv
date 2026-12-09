using System.Security.Claims;

namespace Meowv.Api.MeowvOS.Identity;

internal static class CurrentUser
{
    public static Guid? Id(ClaimsPrincipal principal)
    {
        var raw = principal.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? principal.FindFirst("sub")?.Value;
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static string? SessionHash(ClaimsPrincipal principal)
    {
        return principal.FindFirst(Policies.SessionHashClaim)?.Value;
    }
}