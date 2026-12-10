using System.Globalization;

namespace Meowv.Api.Camera.Access;

/// <summary>摄像头模块级用户白名单；默认拒绝，新用户无权限。</summary>
internal sealed class CameraGrantStore(CameraDatabase database, IUserDirectory users, TimeProvider clock)
{
    internal async Task<CameraGrant?> FindAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT grant_id, granted_at FROM camera_user_grants WHERE user_id=$id;";
        command.Parameters.AddWithValue("$id", userId.ToString("D"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new CameraGrant(userId, reader.GetString(0), DateTimeOffset.Parse(reader.GetString(1), CultureInfo.CurrentCulture))
            : null;
    }

    internal async Task<CameraGrant[]> ListAsync(CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT user_id, grant_id, granted_at FROM camera_user_grants ORDER BY granted_at;";
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var grants = new List<CameraGrant>();
        while (await reader.ReadAsync(cancellationToken))
            grants.Add(new CameraGrant(Guid.Parse(reader.GetString(0)), reader.GetString(1),
                DateTimeOffset.Parse(reader.GetString(2), CultureInfo.CurrentCulture)));
        return [.. grants];
    }

    /// <summary>重复授予保持原 <c>grant_id</c>，避免撤销后旧票据因重新授权而复活。</summary>
    internal async Task<CameraGrantOutcome> GrantAsync(Guid userId, CancellationToken cancellationToken)
    {
        if (!await users.ExistsAsync(userId, cancellationToken)) return CameraGrantOutcome.UserNotFound;
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = """
                              INSERT INTO camera_user_grants(user_id, granted_at, grant_id) VALUES($id, $now, $grant)
                              ON CONFLICT(user_id) DO NOTHING;
                              """;
        command.Parameters.AddWithValue("$id", userId.ToString("D"));
        command.Parameters.AddWithValue("$now", clock.GetUtcNow().ToUniversalTime().ToString("O"));
        command.Parameters.AddWithValue("$grant", Guid.CreateVersion7().ToString("N"));
        return await command.ExecuteNonQueryAsync(cancellationToken) > 0
            ? CameraGrantOutcome.Granted
            : CameraGrantOutcome.AlreadyGranted;
    }

    internal async Task<CameraGrantOutcome> RevokeAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM camera_user_grants WHERE user_id=$id;";
        command.Parameters.AddWithValue("$id", userId.ToString("D"));
        return await command.ExecuteNonQueryAsync(cancellationToken) > 0
            ? CameraGrantOutcome.Revoked
            : CameraGrantOutcome.NotGranted;
    }
}