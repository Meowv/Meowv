namespace Meowv.Api.Identity.Accounts;

/// <summary>对其他模块只暴露账户存在性与脱敏公开资料，不暴露邮箱或会话。</summary>
internal sealed class UserDirectory(IdentityStore store, IUserAssetStore assets) : IUserDirectory
{
    public async Task<bool> ExistsAsync(Guid userId, CancellationToken cancellationToken = default)
    {
        return await store.FindUserByIdAsync(userId, cancellationToken) is not null;
    }

    public async Task<byte[]?> ReadCustomAvatarAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user?.AvatarPath is not { } path || assets.Resolve(path) is not { } absolute) return null;
        try
        {
            return await File.ReadAllBytesAsync(absolute, cancellationToken);
        }
        catch (FileNotFoundException)
        {
            return null;
        }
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