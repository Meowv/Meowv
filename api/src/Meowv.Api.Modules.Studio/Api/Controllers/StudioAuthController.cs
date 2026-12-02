using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioAuthController(StudioAuthService auth, IStudioStore store, IStudioClock clock) : StudioControllerBase
{
    [HttpPost("/api/studio/auth/email/challenges")]
    [EnableRateLimiting("studio-email")]
    [RequestSizeLimit(4096)]
    [EndpointSummary("发送登录验证码。")]
    public async Task<IResult> Challenge([FromBody] StudioEmailChallengeRequest? request, CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(request?.Email, null, cancellationToken);
        return StudioResults.From(result, HttpContext, challenge =>
            Results.Json(challenge, StudioJson.Options, statusCode: StatusCodes.Status202Accepted));
    }

    [HttpPost("/api/studio/auth/email/verify")]
    [EnableRateLimiting("studio-auth")]
    [RequestSizeLimit(4096)]
    [EndpointSummary("验证邮箱验证码并建立浏览器会话。")]
    public async Task<IResult> Verify([FromBody] StudioEmailVerificationRequest? request, CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, null, cancellationToken);
        if (result?.Token is not { } token)
            return InvalidCode(HttpContext);
        Response.Cookies.Append(StudioPolicies.Cookie, token, SessionCookie(StudioAuthService.SessionDuration));
        return Results.Json(StudioUserProfileResponse.From(result.User), StudioJson.Options);
    }

    [HttpPost("/api/studio/auth/logout")]
    [Authorize(Policy = StudioPolicies.User)]
    [EnableRateLimiting("studio-write")]
    [EndpointSummary("撤销当前浏览器会话。")]
    public async Task<IResult> Logout(CancellationToken cancellationToken)
    {
        if (StudioCurrentUser.SessionHash(User) is { } hash)
            await store.RevokeSessionAsync(hash, clock.UtcNow, cancellationToken);
        ClearSession(Response);
        return Results.NoContent();
    }

    internal static void ClearSession(HttpResponse response)
    {
        response.Cookies.Delete(StudioPolicies.Cookie, SessionCookie(null));
    }

    internal static IResult InvalidCode(HttpContext context)
    {
        return StudioResults.Error(400, "验证码无效或已过期。", "invalid_code", context);
    }

    private static CookieOptions SessionCookie(TimeSpan? lifetime)
    {
        return new CookieOptions
        {
            HttpOnly = true, Secure = true, SameSite = SameSiteMode.Lax, Path = StudioPolicies.CookiePath,
            MaxAge = lifetime, IsEssential = true
        };
    }
}