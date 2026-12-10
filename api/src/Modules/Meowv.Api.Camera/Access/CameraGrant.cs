namespace Meowv.Api.Camera.Access;

/// <summary>一次有效授权；<see cref="GrantId"/> 每次重新授予都会生成新值。</summary>
internal sealed record CameraGrant(Guid UserId, string GrantId, DateTimeOffset GrantedAt);

internal enum CameraGrantOutcome
{
    UserNotFound,
    Granted,
    AlreadyGranted,
    Revoked,
    NotGranted
}
