namespace Meowv.Api.Camera.Access.Contracts;

/// <summary>本人准入状态与服务可用性；不包含任何设备信息。</summary>
internal sealed record CameraAccessResponse(string Status, bool Authorized, bool ServiceAvailable);
