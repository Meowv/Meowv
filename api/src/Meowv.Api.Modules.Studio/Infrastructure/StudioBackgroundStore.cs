using System.Globalization;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioBackgroundStore(StudioDatabase database) : IStudioBackgroundStore
{
    private const string SaveSql = """
                                   INSERT INTO studio_backgrounds(user_id, content, content_type, revision, updated_at)
                                   VALUES($user, $content, $type, $revision, $now)
                                   ON CONFLICT(user_id) DO UPDATE SET content=excluded.content,
                                       content_type=excluded.content_type, revision=excluded.revision, updated_at=excluded.updated_at;

                                   INSERT INTO studio_preferences(user_id, json, revision, updated_at)
                                   VALUES($user, json_object('backgroundImage', $reference), 1, $now)
                                   ON CONFLICT(user_id) DO UPDATE SET
                                       json=json_set(CASE WHEN json_valid(studio_preferences.json) THEN
                                           CASE WHEN json_type(studio_preferences.json)='object'
                                               THEN studio_preferences.json ELSE '{}' END ELSE '{}' END,
                                           '$.backgroundImage', $reference), revision=studio_preferences.revision+1, updated_at=excluded.updated_at;
                                   """;

    private const string ReadDeletionStateSql = """
                                                SELECT COALESCE(background.revision, '') AS revision FROM studio_users user
                                                 LEFT JOIN studio_backgrounds background ON background.user_id=user.id
                                                 WHERE user.id=$user;
                                                """;

    private const string DeleteSql = """
                                     DELETE FROM studio_backgrounds WHERE user_id=$user;
                                     UPDATE studio_preferences SET
                                         json=json_set(
                                             CASE WHEN json_valid(json) THEN
                                                 CASE WHEN json_type(json)='object' THEN json ELSE '{}' END
                                             ELSE '{}' END,
                                             '$.backgroundImage', NULL), revision=revision+1, updated_at=$now
                                     WHERE user_id=$user AND CASE
                                         WHEN json_valid(json)=0 THEN 1
                                         WHEN json_type(json)<>'object' THEN 1
                                         ELSE json_extract(json, '$.backgroundImage') LIKE 'cloud-wallpaper:%'
                                             AND ($reference IS NULL OR json_extract(json, '$.backgroundImage')=$reference)
                                     END;
                                     """;

    public async Task<StudioBackground?> GetAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT content, content_type, revision, updated_at FROM studio_backgrounds WHERE user_id=$user;";
        command.Parameters.AddWithValue("$user", userId.ToString("D"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new StudioBackground(reader.GetFieldValue<byte[]>(0), reader.GetString(1), reader.GetString(2),
                DateTimeOffset.Parse(reader.GetString(3), CultureInfo.InvariantCulture))
            : null;
    }

    public async Task<bool> SaveAsync(Guid userId, StudioBackground background, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT 1 FROM studio_users WHERE id=$user;";
        command.Parameters.AddWithValue("$user", userId.ToString("D"));
        if (await command.ExecuteScalarAsync(cancellationToken) is null) return false;

        command.CommandText = SaveSql;
        command.Parameters.AddWithValue("$content", background.Content);
        command.Parameters.AddWithValue("$type", background.ContentType);
        command.Parameters.AddWithValue("$revision", background.Revision);
        command.Parameters.AddWithValue("$reference", background.Reference);
        command.Parameters.AddWithValue("$now", background.UpdatedAt.ToString("O", CultureInfo.InvariantCulture));
        await command.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return true;
    }

    public async Task<StudioBackgroundDeletion> DeleteAsync(Guid userId, string? expectedRevision, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction();
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = ReadDeletionStateSql;
        command.Parameters.AddWithValue("$user", userId.ToString("D"));
        if (await command.ExecuteScalarAsync(cancellationToken) is not string currentRevision)
            return StudioBackgroundDeletion.UserNotFound;
        if (expectedRevision is not null && currentRevision.Length > 0 && expectedRevision != currentRevision)
            return StudioBackgroundDeletion.RevisionConflict;

        command.CommandText = DeleteSql;
        command.Parameters.AddWithValue("$reference", expectedRevision is null ? DBNull.Value : (object)$"cloud-wallpaper:{expectedRevision}");
        command.Parameters.AddWithValue("$now", now.ToString("O", CultureInfo.InvariantCulture));
        await command.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return StudioBackgroundDeletion.Deleted;
    }
}