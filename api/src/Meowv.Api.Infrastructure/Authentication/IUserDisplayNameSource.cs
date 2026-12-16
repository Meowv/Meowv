namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>只提供已保存的公开称呼，不暴露用户的其他偏好。</summary>
public interface IUserDisplayNameSource
{
    Task<string?> GetDisplayNameAsync(Guid userId, CancellationToken token);
}