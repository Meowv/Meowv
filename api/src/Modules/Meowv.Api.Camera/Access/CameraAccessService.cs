using Microsoft.Data.Sqlite;

namespace Meowv.Api.Camera.Access;

/// <summary>
///     摄像头准入判定：用户会话必须有效、授权必须存在且版本一致。
///     存储异常按不可用处理，不沿用旧的允许结果。
/// </summary>
internal sealed class CameraAccessService(
    CameraGrantStore grants,
    IUserSessionValidator sessions,
    XiaomiModuleRuntime runtime,
    ILogger<CameraAccessService> logger)
{
    internal async Task<CameraAccessDecision> EvaluateAsync(UserSession session, CancellationToken cancellationToken)
    {
        if (session.State == UserSessionState.Unavailable) return new CameraAccessDecision(CameraAccessStatus.Unavailable);
        if (session.Identity is not { } identity) return new CameraAccessDecision(CameraAccessStatus.Unauthenticated);
        return await EvaluateAsync(identity, cancellationToken);
    }

    internal async Task<CameraAccessDecision> EvaluateAsync(UserIdentity identity, CancellationToken cancellationToken)
    {
        try
        {
            if (!await sessions.IsActiveAsync(identity.UserId, identity.SessionHash, cancellationToken))
                return new CameraAccessDecision(CameraAccessStatus.Unauthenticated);
            var grant = await grants.FindAsync(identity.UserId, cancellationToken);
            return grant is null
                ? new CameraAccessDecision(CameraAccessStatus.Forbidden)
                : new CameraAccessDecision(CameraAccessStatus.Authorized, grant);
        }
        catch (Exception error) when (error is SqliteException or ApiDatabaseSchemaException or InvalidOperationException)
        {
            logger.LogWarning("摄像头授权检查失败，类型 {ErrorType}。", error.GetType().Name);
            return new CameraAccessDecision(CameraAccessStatus.Unavailable);
        }
    }

    /// <summary>票据复查：会话仍有效且授权版本未变。</summary>
    internal async Task<bool> IsTicketAuthorizedAsync(Guid userId, string sessionHash, string grantId, CancellationToken cancellationToken)
    {
        try
        {
            if (!await sessions.IsActiveAsync(userId, sessionHash, cancellationToken)) return false;
            var grant = await grants.FindAsync(userId, cancellationToken);
            return grant is not null && string.Equals(grant.GrantId, grantId, StringComparison.Ordinal);
        }
        catch (Exception error) when (error is SqliteException or ApiDatabaseSchemaException or InvalidOperationException)
        {
            logger.LogWarning("摄像头票据授权复查失败，类型 {ErrorType}。", error.GetType().Name);
            return false;
        }
    }

    /// <summary>对外展示的服务可用性；不暴露设备信息。</summary>
    internal string ServiceStatus()
    {
        return runtime.Status;
    }
}