using System.Security.Cryptography;

namespace Meowv.Api.Modules.Studio.Application;

public sealed class StudioBackgroundService(IStudioBackgroundStore store, IStudioClock clock)
{
    public const int MaxBytes = 5 * 1024 * 1024;
    private static readonly (string Extension, string ContentType)[] Formats =
    [
        (".png", "image/png"), (".jpg", "image/jpeg"), (".webp", "image/webp"), (".gif", "image/gif")
    ];

    public async Task<StudioAccountResult<StudioBackground>> UploadAsync(Guid userId, byte[] content, CancellationToken cancellationToken)
    {
        if (content.Length == 0)
            return StudioAccountResult<StudioBackground>.Failure(StudioErrorCodes.Validation, "请选择图片文件。");
        if (content.Length > MaxBytes)
            return StudioAccountResult<StudioBackground>.Failure(StudioErrorCodes.PayloadTooLarge, "云壁纸不能超过 5 MiB。");

        var format = Formats.FirstOrDefault(candidate => StudioUserService.IsSupportedImage(content, candidate.Extension));
        if (format.ContentType is null)
            return StudioAccountResult<StudioBackground>.Failure(StudioErrorCodes.Validation, "仅支持 PNG / JPEG / WebP / GIF。");

        var revision = Convert.ToHexStringLower(SHA256.HashData(content));
        var background = new StudioBackground(content, format.ContentType, revision, clock.UtcNow);
        return await store.SaveAsync(userId, background, cancellationToken)
            ? StudioAccountResult<StudioBackground>.Success(background)
            : StudioAccountResult<StudioBackground>.Failure(StudioErrorCodes.NotFound, "账号不存在。");
    }

    public async Task<StudioAccountResult<StudioBackground>> GetAsync(Guid userId, string? revision, CancellationToken cancellationToken)
    {
        var background = await store.GetAsync(userId, cancellationToken);
        return background is null || (revision is not null && revision != background.Revision)
            ? StudioAccountResult<StudioBackground>.Failure(StudioErrorCodes.NotFound, "云壁纸不存在或已更新，请刷新账号偏好。")
            : StudioAccountResult<StudioBackground>.Success(background);
    }

    public async Task<StudioAccountResult<bool>> DeleteAsync(Guid userId, CancellationToken cancellationToken)
    {
        return await store.DeleteAsync(userId, clock.UtcNow, cancellationToken)
            ? StudioAccountResult<bool>.Success(true)
            : StudioAccountResult<bool>.Failure(StudioErrorCodes.NotFound, "账号不存在。");
    }
}
