namespace Meowv.Api.Infrastructure.Authentication;

/// <summary>资料保存完成后，通知在线模块刷新公开资料。</summary>
public interface IUserProfileObserver
{
    Task ProfileChangedAsync(Guid userId);
}