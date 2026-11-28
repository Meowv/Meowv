using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[Authorize(Policy = StudioPolicies.User)]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioLoginMethodsController(IStudioStore users, IStudioIdentityStore identities, StudioOptions options) : StudioControllerBase
{
    private Guid? UserId => StudioCurrentUser.Id(User);

    [HttpGet("/api/studio/user/login-methods")]
    [EnableRateLimiting("studio-read")]
    [EndpointSummary("读取本人的密码登录状态和已绑定渠道。")]
    public async Task<IResult> List(CancellationToken cancellationToken)
    {
        if (UserId is not { } id) return UnauthorizedResult();
        var user = await users.FindUserByIdAsync(id, cancellationToken);
        if (user is null) return UnauthorizedResult();
        var passwordAvailable = !string.IsNullOrWhiteSpace(user.PasswordHash) &&
                                (!options.RequireEmailVerification || user.EmailVerified);
        var linked = await identities.ListAsync(id, cancellationToken);
        Response.Headers.CacheControl = "no-store";
        return Results.Json(new StudioLoginMethodsResponse(passwordAvailable, linked), StudioJson.Options);
    }

    [HttpDelete("/api/studio/user/login-methods/{provider}")]
    [EnableRateLimiting("studio-write")]
    [EndpointSummary("解绑本人登录渠道，同时保留可用的密码登录方式。")]
    public async Task<IResult> Unlink(string provider, CancellationToken cancellationToken)
    {
        if (UserId is not { } id) return UnauthorizedResult();
        if (provider is not ("github" or "google" or "wechat"))
            return StudioResults.Error(400, "未知登录渠道。", StudioErrorCodes.Validation, HttpContext);

        return await identities.UnlinkAsync(id, provider, options.RequireEmailVerification, cancellationToken)
            ? Results.NoContent()
            : StudioResults.Error(409, "解绑前请先确保可以使用密码登录。", "last_login_method", HttpContext);
    }

    private IResult UnauthorizedResult() =>
        StudioResults.Error(401, "登录状态无效。", StudioErrorCodes.Unauthorized, HttpContext);
}
