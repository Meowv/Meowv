using System.Security.Claims;

namespace Meowv.Api.Modules.OS.Infrastructure.Identity;

public static class OSCurrentUser
{
    public static Guid? Id(ClaimsPrincipal principal)
    {
        var raw = principal.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? principal.FindFirst("sub")?.Value;
        return Guid.TryParse(raw, out var id) ? id : null;
    }

    public static string? SessionHash(ClaimsPrincipal principal)
    {
        return principal.FindFirst(OSPolicies.SessionHashClaim)?.Value;
    }
}