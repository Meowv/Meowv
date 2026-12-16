using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.Identity.Authentication;

internal static class UserEndpoints
{
    internal static void MapUserEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/identity/users/me", Profile)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-read")
            .WithSummary("读取当前用户的邮箱及头像版本。");

        endpoints.MapGet("/identity/users/me/avatar", Avatar)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-read")
            .WithSummary("读取当前用户的自定义或默认头像。");

        endpoints.MapPut("/identity/users/me/avatar", UploadAvatar)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-write")
            .WithMetadata(new RequestSizeLimitAttribute(AvatarLimits.MaxBytes + 4096))
            .WithSummary("上传当前用户头像并重编码为 PNG。");

        endpoints.MapDelete("/identity/users/me/avatar", RemoveAvatar)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-write")
            .WithSummary("移除自定义头像，恢复默认头像。");

        endpoints.MapPost("/identity/users/me/account-deletion-challenges", DeletionChallenge)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-email")
            .WithSummary("向当前用户发送注销验证码。");

        endpoints.MapDelete("/identity/users/me", DeleteAccount)
            .RequireAuthorization(UserAuthorization.Policy)
            .RequireRateLimiting("identity-auth")
            .WithSummary("验证注销码后删除当前身份及关联数据。");
    }

    private static async Task<IResult> Profile(
        HttpContext http,
        [FromServices] IIdentityStore store,
        CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(UserClaims.UserId(http.User)!.Value, cancellationToken);
        return user is null ? IdentityResults.SessionExpired(http) : Results.Json(UserProfileResponse.From(user), IdentityJson.Options);
    }

    private static async Task<IResult> Avatar(
        HttpContext http,
        [FromServices] IIdentityStore store,
        [FromServices] IUserAssetStore assets,
        [FromServices] AvatarProvider defaults,
        CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(UserClaims.UserId(http.User)!.Value, cancellationToken);
        if (user is null) return IdentityResults.SessionExpired(http);
        http.Response.Headers.CacheControl = "private, no-store";
        http.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (user.AvatarPath is { } relative && assets.Resolve(relative) is { } absolute && File.Exists(absolute))
            return Results.File(absolute, "image/png");
        var avatar = await defaults.GetAsync(user, cancellationToken);
        return avatar is { } image ? Results.File(image.Content, image.Type) : Results.NotFound();
    }

    private static async Task<IResult> UploadAvatar(
        HttpContext http,
        [FromServices] IIdentityStore store,
        [FromServices] IUserAssetStore assets,
        [FromServices] IEnumerable<IUserProfileObserver> observers,
        [FromServices] AvatarEncoder encoder,
        [FromServices] IdentityOptions options,
        CancellationToken cancellationToken)
    {
        var file = http.Request.HasFormContentType
            ? (await http.Request.ReadFormAsync(cancellationToken)).Files.GetFile("file")
            : null;
        if (file is null || file.Length == 0)
            return IdentityResults.Error(400, "请选择图片文件。", IdentityErrors.Validation, http);
        if (file.Length > Math.Min(AvatarLimits.MaxBytes, options.AvatarMaxBytes))
            return IdentityResults.Error(413, "头像超过大小上限。", IdentityErrors.PayloadTooLarge, http);
        await using var buffer = new MemoryStream();
        await file.CopyToAsync(buffer, cancellationToken);
        var png = await encoder.EncodeAsync(buffer.ToArray(), Path.GetExtension(file.FileName), cancellationToken);
        if (png is null)
            return IdentityResults.Error(400, "无法读取该头像，请尝试 PNG、JPEG、WebP 或 GIF。", IdentityErrors.Validation, http);

        var userId = UserClaims.UserId(http.User)!.Value;
        var path = await assets.SaveAsync(userId, $"{Guid.NewGuid():N}.png", png, cancellationToken);
        (string? PreviousPath, long Revision)? updated;
        try
        {
            updated = await store.SetAvatarAsync(userId, path, CancellationToken.None);
        }
        catch
        {
            await assets.DeleteAsync(path, CancellationToken.None);
            throw;
        }

        if (updated is null)
        {
            await assets.DeleteAsync(path, CancellationToken.None);
            return IdentityResults.SessionExpired(http);
        }

        if (updated.Value.PreviousPath is { } old) await assets.DeleteAsync(old, CancellationToken.None);
        foreach (var observer in observers)
            await observer.ProfileChangedAsync(UserClaims.UserId(http.User)!.Value);
        return Results.NoContent();
    }

    private static async Task<IResult> RemoveAvatar(
        HttpContext http,
        [FromServices] IIdentityStore store,
        [FromServices] IUserAssetStore assets,
        [FromServices] IEnumerable<IUserProfileObserver> observers,
        CancellationToken cancellationToken)
    {
        var updated = await store.SetAvatarAsync(UserClaims.UserId(http.User)!.Value, null, cancellationToken);
        if (updated is null) return IdentityResults.SessionExpired(http);
        if (updated.Value.PreviousPath is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        foreach (var observer in observers)
            await observer.ProfileChangedAsync(UserClaims.UserId(http.User)!.Value);
        return Results.NoContent();
    }

    private static async Task<IResult> DeletionChallenge(
        HttpContext http,
        [FromServices] IdentityService auth,
        CancellationToken cancellationToken)
    {
        var result = await auth.IssueAsync(null, UserClaims.UserId(http.User)!.Value, cancellationToken);
        return IdentityResults.From(result, http, challenge =>
            Results.Json(challenge, IdentityJson.Options, statusCode: StatusCodes.Status202Accepted));
    }

    private static async Task<IResult> DeleteAccount(
        HttpContext http,
        [FromServices] IdentityService auth,
        [FromServices] IUserAssetStore assets,
        [FromServices] AvatarProvider defaults,
        [FromServices] UserSessionEvents events,
        [FromBody] EmailVerificationRequest? request,
        CancellationToken cancellationToken)
    {
        var userId = UserClaims.UserId(http.User)!.Value;
        var result = request is null ? null : await auth.VerifyAsync(request, userId, cancellationToken);
        if (result is null) return IdentityResults.InvalidCode(http);
        if (result.RemovedAvatar is { } path) await assets.DeleteAsync(path, CancellationToken.None);
        defaults.Forget(result.User.Id);
        // 账户已删除：通知订阅者清理该用户的派生票据与长连接。
        await events.PublishAsync(new UserSessionEnded(result.User.Id, null), CancellationToken.None);
        IdentityEndpoints.ClearSession(http.Response);
        return Results.NoContent();
    }
}