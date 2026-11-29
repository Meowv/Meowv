using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioOAuthController(StudioOAuthService oauth) : StudioControllerBase
{
    [HttpGet("/api/studio/auth/external")]
    [AllowAnonymous]
    [EnableRateLimiting("studio-read")]
    public IResult Providers() => Results.Json(new StudioOAuthProvidersResponse(oauth.Providers()), StudioJson.Options);

    [HttpPost("/api/studio/auth/external/{provider}/start")]
    [AllowAnonymous]
    [EnableRateLimiting("studio-auth")]
    public IResult Start(string provider) => Begin(provider, null, null);

    [HttpPost("/api/studio/user/login-methods/{provider}/start")]
    [Authorize(Policy = StudioPolicies.User)]
    [EnableRateLimiting("studio-write")]
    public IResult StartLink(string provider) =>
        StudioCurrentUser.Id(User) is { } owner && StudioCurrentUser.TokenId(User) is { } session
            ? Begin(provider, owner, session)
            : UnauthorizedResult();

    [HttpGet("/api/studio/auth/external/{provider}/callback")]
    [AllowAnonymous]
    [EnableRateLimiting("studio-auth")]
    public async Task<IResult> Callback(string provider, [FromQuery] string? state, [FromQuery] string? code)
    {
        Response.Headers.CacheControl = "no-store";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        var destination = await oauth.CallbackAsync(provider, state, code);
        return destination is null ? Results.NotFound() : Results.Redirect(destination);
    }

    [HttpPost("/api/studio/auth/external/complete")]
    [AllowAnonymous]
    [EnableRateLimiting("studio-auth")]
    public async Task<IResult> Complete([FromBody] StudioOAuthFinishRequest request, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        var result = await oauth.CompleteAsync(request, null, null, Request.Headers.UserAgent.ToString(), cancellationToken);
        return StudioResults.From(result, HttpContext, issued => Results.Json(new StudioAuthSessionResponse
        {
            Token = issued!.Token, ExpiresAt = issued.ExpiresAt, User = StudioUserProfileResponse.From(issued.User)
        }, StudioJson.Options));
    }

    [HttpPost("/api/studio/user/login-methods/complete")]
    [Authorize(Policy = StudioPolicies.User)]
    [EnableRateLimiting("studio-write")]
    public async Task<IResult> CompleteLink([FromBody] StudioOAuthFinishRequest request, CancellationToken cancellationToken)
    {
        Response.Headers.CacheControl = "no-store";
        if (StudioCurrentUser.Id(User) is not { } owner || StudioCurrentUser.TokenId(User) is not { } session) return UnauthorizedResult();
        var result = await oauth.CompleteAsync(request, owner, session, null, cancellationToken);
        return StudioResults.From(result, HttpContext);
    }

    private IResult Begin(string provider, Guid? owner, string? session)
    {
        Response.Headers.CacheControl = "no-store";
        var started = oauth.Start(provider, owner, session);
        return started is null
            ? StudioResults.Error(404, "该第三方登录渠道暂不可用。", StudioErrorCodes.NotFound, HttpContext)
            : Results.Json(started, StudioJson.Options);
    }

    private IResult UnauthorizedResult() => StudioResults.Error(401, "登录状态无效。", StudioErrorCodes.Unauthorized, HttpContext);
}
