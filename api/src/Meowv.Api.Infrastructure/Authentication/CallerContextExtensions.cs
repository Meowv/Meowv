using System.Security.Claims;

namespace Meowv.Api.Infrastructure.Authentication;

public static class CallerContextExtensions
{
    /// <summary>
    ///     按认证方案区分主体：只有 <see cref="UserAuthorization.Scheme" /> 的 identity 视为平台用户，
    ///     只有携带访客会话声明的 identity 视为聊天访客。不遍历所有 principal 后取第一个 ID。
    /// </summary>
    public static CallerContext ToCallerContext(this HttpContext context)
    {
        var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
        Guid? userId = null;
        string? userSessionHash = null;
        string? guestId = null;
        string? guestSessionHash = null;

        foreach (var identity in context.User.Identities)
        {
            if (string.Equals(identity.AuthenticationType, UserAuthorization.Scheme, StringComparison.Ordinal))
            {
                if (userId is null && Guid.TryParse(identity.FindFirst(ClaimTypes.NameIdentifier)?.Value, out var parsed))
                {
                    userId = parsed;
                    userSessionHash = identity.FindFirst(UserAuthorization.SessionClaim)?.Value;
                }

                continue;
            }

            if (guestId is null && identity.FindFirst(CallerClaims.GuestSessionHash)?.Value is { Length: > 0 } hash)
            {
                guestId = identity.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                guestSessionHash = hash;
            }
        }

        var version = ApiAuthorization.GetVersion(context.User);
        return new CallerContext(ip, userId, userSessionHash, guestId, guestSessionHash, version > 0 ? version : null);
    }
}