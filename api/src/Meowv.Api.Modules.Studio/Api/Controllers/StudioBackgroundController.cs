using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[Authorize(Policy = StudioPolicies.User)]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioBackgroundController(StudioBackgroundService backgrounds) : StudioControllerBase
{
    [HttpPost("/api/studio/user/background")]
    [EnableRateLimiting("studio-write")]
    [RequestSizeLimit(StudioBackgroundService.MaxBytes + 4096)]
    [EndpointSummary("主动上传本人云壁纸，同时更新背景偏好；支持 PNG/JPEG/WebP/GIF。")]
    public async Task<IResult> Upload(IFormFile? file, CancellationToken cancellationToken)
    {
        if (StudioCurrentUser.Id(User) is not { } userId) return UnauthorizedResult();
        if (file is null || file.Length == 0)
            return StudioResults.Error(400, "请选择图片文件。", StudioErrorCodes.Validation, HttpContext);
        if (file.Length > StudioBackgroundService.MaxBytes)
            return StudioResults.Error(413, "云壁纸不能超过 5 MiB。", StudioErrorCodes.PayloadTooLarge, HttpContext);

        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var result = await backgrounds.UploadAsync(userId, buffer.ToArray(), cancellationToken);
        Response.Headers.CacheControl = "private, no-store";
        return StudioResults.From(result, HttpContext, background => Results.Json(new StudioBackgroundResponse(background.Reference, background.Content.Length, background.ContentType, background.UpdatedAt), StudioJson.Options));
    }

    [HttpGet("/api/studio/user/background")]
    [EnableRateLimiting("studio-read")]
    [EndpointSummary("读取当前用户主动上传的背景；可按内容版本核对。")]
    public async Task<IResult> Download([FromQuery] string? revision, CancellationToken cancellationToken)
    {
        if (StudioCurrentUser.Id(User) is not { } userId) return UnauthorizedResult();
        if (!IsRevisionValid(revision))
            return StudioResults.Error(400, "背景版本无效。", StudioErrorCodes.Validation, HttpContext);

        var result = await backgrounds.GetAsync(userId, revision, cancellationToken);
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return StudioResults.From(result, HttpContext, background => Results.File(background.Content, background.ContentType));
    }

    [HttpDelete("/api/studio/user/background")]
    [EnableRateLimiting("studio-write")]
    [EndpointSummary("删除本人云壁纸；可按看到的内容版本校验，保留其他偏好与桌面数据。")]
    public async Task<IResult> Delete([FromQuery] string? revision, CancellationToken cancellationToken)
    {
        if (StudioCurrentUser.Id(User) is not { } userId) return UnauthorizedResult();
        if (!IsRevisionValid(revision))
            return StudioResults.Error(400, "背景版本无效。", StudioErrorCodes.Validation, HttpContext);
        var result = await backgrounds.DeleteAsync(userId, revision, cancellationToken);
        return StudioResults.From(result, HttpContext, _ => Results.Json(new StudioMessageResponse("云壁纸已删除。"), StudioJson.Options));
    }

    private static bool IsRevisionValid(string? revision)
    {
        return revision is null || (revision.Length == 64 && revision.All(character => "0123456789abcdef".Contains(character)));
    }

    private IResult UnauthorizedResult()
    {
        return StudioResults.Error(401, "登录状态无效。", StudioErrorCodes.Unauthorized, HttpContext);
    }
}