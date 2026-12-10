using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;

namespace Meowv.Api.Music.Http;

/// <summary>读取可选的 MeowvOS 登录用户；未登录返回 null，不触发挑战。</summary>
internal static class MusicOptionalUser
{
    internal static async Task<string?> IdAsync(HttpContext context)
    {
        var result = await context.AuthenticateAsync(ApiAuthorization.OSSessionScheme);
        return result.Succeeded ? result.Principal?.FindFirstValue(ClaimTypes.NameIdentifier) : null;
    }
}
