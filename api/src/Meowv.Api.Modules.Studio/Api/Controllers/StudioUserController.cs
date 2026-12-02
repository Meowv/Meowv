using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[Authorize(Policy = StudioPolicies.User)]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioUserController(
    IStudioStore store,
    StudioUserService users,
    StudioAuthService auth,
    IStudioUserAssetStore assets,
    StudioAvatarEncoder encoder,
    StudioAvatarProvider defaults,
    StudioOptions options) : StudioControllerBase
{
    private Guid UserId => StudioCurrentUser.Id(User)!.Value;

    [HttpGet("/api/studio/user/profile")]
    [EnableRateLimiting("studio-read")]
    [EndpointSummary("读取当前用户的邮箱及头像版本。")]
    public async Task<IResult> Profile(CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(UserId, cancellationToken);
        return user is null ? UnauthorizedResult() : Results.Json(StudioUserProfileResponse.From(user), StudioJson.Options);
    }

    [HttpGet("/api/studio/user/preferences")]
    [EnableRateLimiting("studio-read")]
    [EndpointSummary("读取当前用户偏好与版本。")]
    public async Task<IResult> Preferences(CancellationToken cancellationToken)
    {
        var result = await users.ReadPreferencesAsync(UserId, cancellationToken);
        Response.Headers.ETag = StudioRevision.Format("preferences", result.Revision);
        return Results.Json(result, StudioJson.Options);
    }

    [HttpPut("/api/studio/user/preferences")]
    [EnableRateLimiting("studio-write")]
    [RequestSizeLimit(64 * 1024)]
    [EndpointSummary("按 If-Match 版本保存当前用户偏好。")]
    public async Task<IResult> PutPreferences([FromBody] StudioUpdatePreferencesRequest? request, CancellationToken cancellationToken)
    {
        if (request?.Preferences is null)
            return StudioResults.Error(400, "偏好不能为空。", StudioErrorCodes.Validation, HttpContext);
        var expected = StudioRevision.Parse(Request.Headers.IfMatch, "preferences");
        if (expected is null)
            return StudioResults.Error(400, "需要有效的 If-Match 偏好版本。", StudioErrorCodes.RevisionRequired, HttpContext);
        var (saved, current) = await users.PutPreferencesAsync(UserId, request.Preferences, expected.Value, cancellationToken);
        Response.Headers.ETag = StudioRevision.Format("preferences", current.Revision);
        return saved
            ? Results.Json(current, StudioJson.Options)
            : Results.Json(
                new StudioPreferencesConflictResponse(StudioErrorCodes.RevisionConflict, current), StudioJson.Options, statusCode: 409);
    }

    [HttpGet("/api/studio/user/avatar")]
    [EnableRateLimiting("studio-read")]
    [EndpointSummary("读取当前用户的自定义或默认头像。")]
    public async Task<IResult> Avatar(CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(UserId, cancellationToken);
        if (user is null) return UnauthorizedResult();
        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (user.AvatarPath is { } relative && assets.Resolve(relative) is { } absolute && System.IO.File.Exists(absolute))
            return Results.File(absolute, "image/png");
        var avatar = await defaults.GetAsync(user, cancellationToken);
        return avatar is { } image ? Results.File(image.Content, image.Type) : Results.NotFound();
    }

    [HttpPost("/api/studio/user/avatar")]
    [EnableRateLimiting("studio-write")]
    [RequestSizeLimit(StudioDesktopLimits.MaxAvatarBytes + 4096)]
    [EndpointSummary("上传当前用户头像并重编码为 PNG。")]
    public async Task<IResult> UploadAvatar(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return StudioResults.Error(400, "请选择图片文件。", StudioErrorCodes.Validation, HttpContext);
        if (file.Length > Math.Min(StudioDesktopLimits.MaxAvatarBytes, options.AvatarMaxBytes))
            return StudioResults.Error(413, "头像超过大小上限。", StudioErrorCodes.PayloadTooLarge, HttpContext);
        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var png = await encoder.EncodeAsync(buffer.ToArray(), Path.GetExtension(file.FileName), cancellationToken);
        if (png is null)
            return StudioResults.Error(400, "无法读取该头像，请尝试 PNG、JPEG、WebP 或 GIF。", StudioErrorCodes.Validation, HttpContext);

        var path = await assets.SaveAsync(UserId, $"{Guid.NewGuid():N}.png", png, cancellationToken);
        (string? PreviousPath, long Revision)? updated;
        try
        {
            updated = await store.SetAvatarAsync(UserId, path, CancellationToken.None);
        }
        catch
        {
            await assets.DeleteAsync(path, CancellationToken.None);
            throw;
        }

        if (updated is null)
        {
            await assets.DeleteAsync(path, CancellationToken.None);
            return UnauthorizedResult();
        }

        if (updated.Value.PreviousPath is { } old) await assets.DeleteAsync(old, CancellationToken.None);
        return Results.NoContent();
    }

    [HttpDelete("/api/studio/user/avatar")]
    [EnableRateLimiting("studio-write")]
    [EndpointSummary("移除自定义头像，恢复默认头像。")]
    public async Task<IResult> RemoveAvatar(CancellationToken cancellationToken)
    {
        var updated = await store.SetAvatarAsync(UserId, null, cancellationToken);
        if (updated is null) return UnauthorizedResult();
        if (updated.Value.PreviousPath is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        return Results.NoContent();
    }

    [HttpPost("/api/studio/user/account/challenges")]
    [EnableRateLimiting("studio-email")]
    [EndpointSummary("向当前用户发送注销验证码。")]
    public async Task<IResult> DeletionChallenge(CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(null, UserId, cancellationToken);
        return StudioResults.From(result, HttpContext, challenge =>
            Results.Json(challenge, StudioJson.Options, statusCode: 202));
    }

    [HttpDelete("/api/studio/user/account")]
    [EnableRateLimiting("studio-auth")]
    [EndpointSummary("验证注销码后删除当前身份及关联数据。")]
    public async Task<IResult> DeleteAccount([FromBody] StudioEmailVerificationRequest? request, CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, UserId, cancellationToken);
        if (result is null) return StudioAuthController.InvalidCode(HttpContext);
        if (result.RemovedAvatar is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        defaults.Forget(result.User.Id);
        StudioAuthController.ClearSession(Response);
        return Results.NoContent();
    }

    private IResult UnauthorizedResult()
    {
        return StudioResults.Error(401, "请重新登录。", StudioErrorCodes.Unauthorized, HttpContext);
    }
}