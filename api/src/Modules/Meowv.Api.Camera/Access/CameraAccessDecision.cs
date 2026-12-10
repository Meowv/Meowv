namespace Meowv.Api.Camera.Access;

internal enum CameraAccessStatus
{
    /// <summary>用户会话有效且授权有效。</summary>
    Authorized,

    /// <summary>会话无效或过期。</summary>
    Unauthenticated,

    /// <summary>已登录但没有摄像头授权。</summary>
    Forbidden,

    /// <summary>身份或授权存储不可用。</summary>
    Unavailable
}

internal sealed record CameraAccessDecision(CameraAccessStatus Status, CameraGrant? Grant = null)
{
    public bool IsAuthorized => Status == CameraAccessStatus.Authorized && Grant is not null;
}
