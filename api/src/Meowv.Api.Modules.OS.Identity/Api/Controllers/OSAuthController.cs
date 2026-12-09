using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Identity.Api.Controllers;

[ApiController]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSAuthController(OSAuthService auth, IOSStore store, IOSClock clock) : OSControllerBase
{
    [HttpPost("/api/os/auth/email/challenges")]
    [HttpPost("/api/v1/os/identity/email-challenges")]
    [EnableRateLimiting("os-email")]
    [RequestSizeLimit(4096)]
    [EndpointSummary("发送登录验证码。")]
    public async Task<IResult> Challenge([FromBody] OSEmailChallengeRequest? request, CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(request?.Email, null, cancellationToken);
        return OSResults.From(result, HttpContext, challenge =>
            Results.Json(challenge, IdentityJson.Options, statusCode: StatusCodes.Status202Accepted));
    }

    [HttpPost("/api/os/auth/email/verify")]
    [HttpPost("/api/v1/os/identity/email-challenges/verify")]
    [HttpPost("/api/v1/os/identity/sessions")]
    [EnableRateLimiting("os-auth")]
    [RequestSizeLimit(4096)]
    [EndpointSummary("验证邮箱验证码并建立浏览器会话。")]
    public async Task<IResult> Verify([FromBody] OSEmailVerificationRequest? request, CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, null, cancellationToken);
        if (result?.Token is not { } token)
            return InvalidCode(HttpContext);
        Response.Cookies.Append(OSPolicies.Cookie, token, SessionCookie(OSAuthService.SessionDuration));
        return Results.Json(OSUserProfileResponse.From(result.User), IdentityJson.Options);
    }

    [HttpPost("/api/os/auth/logout")]
    [HttpPost("/api/v1/os/identity/sessions/current")]
    [HttpDelete("/api/v1/os/identity/sessions/current")]
    [Authorize(Policy = OSPolicies.User)]
    [EnableRateLimiting("os-write")]
    [EndpointSummary("撤销当前浏览器会话。")]
    public async Task<IResult> Logout(CancellationToken cancellationToken)
    {
        if (OSCurrentUser.SessionHash(User) is { } hash)
            await store.RevokeSessionAsync(hash, clock.UtcNow, cancellationToken);
        ClearSession(Response);
        return Results.NoContent();
    }

    internal static void ClearSession(HttpResponse response)
    {
        response.Cookies.Delete(OSPolicies.Cookie, SessionCookie(null));
    }

    internal static IResult InvalidCode(HttpContext context)
    {
        return OSResults.Error(400, "验证码无效或已过期。", "invalid_code", context);
    }

    private static CookieOptions SessionCookie(TimeSpan? lifetime)
    {
        return new CookieOptions
        {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.Lax, Path = OSPolicies.CookiePath,
            MaxAge = lifetime, IsEssential = true
        };
    }
}