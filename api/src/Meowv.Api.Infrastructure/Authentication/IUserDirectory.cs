namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>经过脱敏的公开用户资料；不含邮箱、会话或第三方凭据。</summary>
public sealed record UserPublicProfile(Guid Id, string DisplayName, long AvatarRevision, bool HasCustomAvatar);

/// <summary>跨模块只读用户目录：账户存在性与公开资料。</summary>
public interface IUserDirectory
{
    Task<bool> ExistsAsync(Guid userId, CancellationToken cancellationToken = default);

    /// <summary>优先读取用户上传的头像，缺失时由 Identity 获取邮箱关联头像。</summary>
    Task<(byte[] Content, string Type)?> ReadAvatarAsync(Guid userId, CancellationToken cancellationToken);

    Task<UserPublicProfile?> FindAsync(Guid userId, CancellationToken cancellationToken = default);
}