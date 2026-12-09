using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Api.Controllers.Identity;

[ApiController]
[Authorize(Policy = OSPolicies.User)]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSUserController(
    IOSStore store,
    OSUserService users,
    OSAuthService auth,
    IOSUserAssetStore assets,
    OSAvatarEncoder encoder,
    OSAvatarProvider defaults,
    OSOptions options) : OSControllerBase
{
    private Guid UserId => OSCurrentUser.Id(User)!.Value;

    [HttpGet("/api/os/user/profile")]
    [EnableRateLimiting("os-read")]
    [EndpointSummary("读取当前用户的邮箱及头像版本。")]
    public async Task<IResult> Profile(CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(UserId, cancellationToken);
        return user is null ? UnauthorizedResult() : Results.Json(OSUserProfileResponse.From(user), OSJson.Options);
    }

    [HttpGet("/api/os/user/preferences")]
    [EnableRateLimiting("os-read")]
    [EndpointSummary("读取当前用户偏好与版本。")]
    public async Task<IResult> Preferences(CancellationToken cancellationToken)
    {
        var result = await users.ReadPreferencesAsync(UserId, cancellationToken);
        Response.Headers.ETag = OSRevision.Format("preferences", result.Revision);
        return Results.Json(result, OSJson.Options);
    }

    [HttpPut("/api/os/user/preferences")]
    [EnableRateLimiting("os-write")]
    [RequestSizeLimit(64 * 1024)]
    [EndpointSummary("按 If-Match 版本保存当前用户偏好。")]
    public async Task<IResult> PutPreferences([FromBody] OSUpdatePreferencesRequest? request, CancellationToken cancellationToken)
    {
        if (request?.Preferences is null)
            return OSResults.Error(400, "偏好不能为空。", OSErrorCodes.Validation, HttpContext);
        var expected = OSRevision.Parse(Request.Headers.IfMatch, "preferences");
        if (expected is null)
            return OSResults.Error(400, "需要有效的 If-Match 偏好版本。", OSErrorCodes.RevisionRequired, HttpContext);
        var (saved, current) = await users.PutPreferencesAsync(UserId, request.Preferences, expected.Value, cancellationToken);
        Response.Headers.ETag = OSRevision.Format("preferences", current.Revision);
        return saved
            ? Results.Json(current, OSJson.Options)
            : Results.Json(
                new OSPreferencesConflictResponse(OSErrorCodes.RevisionConflict, current), OSJson.Options, statusCode: 409);
    }

    [HttpGet("/api/os/user/avatar")]
    [EnableRateLimiting("os-read")]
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

    [HttpPost("/api/os/user/avatar")]
    [EnableRateLimiting("os-write")]
    [RequestSizeLimit(OSDesktopLimits.MaxAvatarBytes + 4096)]
    [EndpointSummary("上传当前用户头像并重编码为 PNG。")]
    public async Task<IResult> UploadAvatar(IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            return OSResults.Error(400, "请选择图片文件。", OSErrorCodes.Validation, HttpContext);
        if (file.Length > Math.Min(OSDesktopLimits.MaxAvatarBytes, options.AvatarMaxBytes))
            return OSResults.Error(413, "头像超过大小上限。", OSErrorCodes.PayloadTooLarge, HttpContext);
        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var png = await encoder.EncodeAsync(buffer.ToArray(), Path.GetExtension(file.FileName), cancellationToken);
        if (png is null)
            return OSResults.Error(400, "无法读取该头像，请尝试 PNG、JPEG、WebP 或 GIF。", OSErrorCodes.Validation, HttpContext);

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

    [HttpDelete("/api/os/user/avatar")]
    [EnableRateLimiting("os-write")]
    [EndpointSummary("移除自定义头像，恢复默认头像。")]
    public async Task<IResult> RemoveAvatar(CancellationToken cancellationToken)
    {
        var updated = await store.SetAvatarAsync(UserId, null, cancellationToken);
        if (updated is null) return UnauthorizedResult();
        if (updated.Value.PreviousPath is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        return Results.NoContent();
    }

    [HttpPost("/api/os/user/account/challenges")]
    [EnableRateLimiting("os-email")]
    [EndpointSummary("向当前用户发送注销验证码。")]
    public async Task<IResult> DeletionChallenge(CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(null, UserId, cancellationToken);
        return OSResults.From(result, HttpContext, challenge =>
            Results.Json(challenge, OSJson.Options, statusCode: 202));
    }

    [HttpDelete("/api/os/user/account")]
    [EnableRateLimiting("os-auth")]
    [EndpointSummary("验证注销码后删除当前身份及关联数据。")]
    public async Task<IResult> DeleteAccount([FromBody] OSEmailVerificationRequest? request, CancellationToken cancellationToken)
    {
        var result = request is null ? null : await auth.VerifyAsync(request, UserId, cancellationToken);
        if (result is null) return OSAuthController.InvalidCode(HttpContext);
        if (result.RemovedAvatar is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        defaults.Forget(result.User.Id);
        OSAuthController.ClearSession(Response);
        return Results.NoContent();
    }

    private IResult UnauthorizedResult()
    {
        return OSResults.Error(401, "请重新登录。", OSErrorCodes.Unauthorized, HttpContext);
    }
}