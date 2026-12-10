using System.Security.Claims;

namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>从已验证的用户身份声明读取主体；调用方必须确保只传入用户方案产生的 principal。</summary>
public static class UserClaims
{
    /// <summary>只从 <see cref="UserAuthorization.Scheme"/> 的 identity 解析，忽略其他方案。</summary>
    public static UserIdentity? Identity(ClaimsPrincipal principal)
    {
        foreach (var identity in principal.Identities)
        {
            if (!string.Equals(identity.AuthenticationType, UserAuthorization.Scheme, StringComparison.Ordinal)) continue;
            if (!Guid.TryParse(identity.FindFirst(ClaimTypes.NameIdentifier)?.Value, out var userId)) continue;
            if (identity.FindFirst(UserAuthorization.SessionClaim)?.Value is not { Length: > 0 } hash) continue;
            return new UserIdentity(userId, hash);
        }

        return null;
    }

    public static Guid? UserId(ClaimsPrincipal principal)
    {
        return Identity(principal)?.UserId;
    }

    public static string? SessionHash(ClaimsPrincipal principal)
    {
        return Identity(principal)?.SessionHash;
    }
}
