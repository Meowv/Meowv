namespace Meowv.Api.Identity.Accounts;

/// <summary>对其他模块只暴露账户存在性与脱敏公开资料，不暴露邮箱或会话。</summary>
internal sealed class UserDirectory(IdentityStore store, IUserAssetStore assets, AvatarProvider defaults) : IUserDirectory
{
    public async Task<bool> ExistsAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await store.FindUserByIdAsync(userId, cancellationToken) is not null;
    }

    public async Task<(byte[] Content, string Type)?> ReadAvatarAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user is null) return null;
        if (user.AvatarPath is { } path && assets.Resolve(path) is { } absolute)
        {
            try
            {
                return (await File.ReadAllBytesAsync(absolute, cancellationToken), "image/png");
            }
            catch (IOException error) when (error is FileNotFoundException or DirectoryNotFoundException)
            {
                // 本地图片已移除，和个人资料页一样回退到邮箱关联头像。
            }
        }

        return await defaults.GetAsync(user, cancellationToken);
    }

    public async Task<UserPublicProfile?> FindAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        return user is null
            ? null
            : new UserPublicProfile(user.Id, user.DisplayName ?? DefaultName(user.Id), user.AvatarRevision, user.AvatarPath is not null);
    }

    /// <summary>未设置昵称时使用与邮箱无关的中性名称，避免公开邮箱前缀。</summary>
    private static string DefaultName(Guid id)
    {
        return "用户" + id.ToString("N")[..6];
    }
}