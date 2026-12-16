using System.Data;
using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.MeowvOS.Workspace;

internal sealed class WorkspaceStore(MeowvOSDatabase database, MeowvOSInitialization runtime) : IWorkspaceStore, IUserDisplayNameSource
{
    public async Task<string?> GetDisplayNameAsync(Guid userId, CancellationToken token)
    {
        if (!runtime.State.CanServe()) return null;
        await using var connection = database.OpenConnection();
        await using var command = Command(connection, null,
            "SELECT json_extract(json,'$.displayName') FROM meowvos_preferences WHERE user_id=$id;", ("$id", userId.ToString("D")));
        return await command.ExecuteScalarAsync(token) as string;
    }

    public async Task<PreferenceDocument?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        return await ReadPreferencesAsync(connection, null, userId, cancellationToken);
    }

    public async Task<(bool Saved, PreferenceDocument? Current)> PutPreferencesAsync(
        PreferenceDocument document, long expectedRevision, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        var current = await ReadPreferencesAsync(connection, transaction, document.UserId, cancellationToken);
        if ((current?.Revision ?? 0) != expectedRevision) return (false, current);

        document.Revision = expectedRevision + 1;
        await using var command = Command(connection, transaction, """
                                                                   INSERT INTO meowvos_preferences(user_id,json,revision,updated_at) VALUES($id,$json,$revision,$now)
                                                                   ON CONFLICT(user_id) DO UPDATE SET json=excluded.json,revision=excluded.revision,updated_at=excluded.updated_at;
                                                                   """, ("$id", document.UserId.ToString("D")), ("$json", document.Json), ("$revision", document.Revision), ("$now", Ts(document.UpdatedAt)));
        await command.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return (true, document);
    }

    public async Task<LayoutDocument?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        return await ReadLayoutAsync(connection, null, userId, cancellationToken);
    }

    public async Task<LayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        var current = await ReadLayoutAsync(connection, transaction, userId, cancellationToken);
        var currentRevision = current?.Revision ?? 0;
        if (currentRevision != expectedRevision)
        {
            transaction.Rollback();
            return new LayoutPutResult { Status = LayoutPutStatus.Conflict, Current = current };
        }

        var newRevision = currentRevision + 1;
        if (current is null)
        {
            try
            {
                await using var insert = connection.CreateCommand();
                insert.Transaction = transaction;
                insert.CommandText = "INSERT INTO meowvos_layouts (user_id, json, revision, updated_at) VALUES ($id, $json, 1, $now);";
                insert.Parameters.AddWithValue("$id", userId.ToString("D"));
                insert.Parameters.AddWithValue("$json", json);
                insert.Parameters.AddWithValue("$now", Ts(now));
                await insert.ExecuteNonQueryAsync(cancellationToken);
            }
            catch (SqliteException ex) when (ex.SqliteErrorCode == 19)
            {
                transaction.Rollback();
                return new LayoutPutResult { Status = LayoutPutStatus.Conflict, Current = await ReadLayoutAsync(connection, null, userId, cancellationToken) };
            }
        }
        else
        {
            await using var update = connection.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = "UPDATE meowvos_layouts SET json=$json, revision=$revision, updated_at=$now WHERE user_id=$id AND revision=$expected;";
            update.Parameters.AddWithValue("$json", json);
            update.Parameters.AddWithValue("$revision", newRevision);
            update.Parameters.AddWithValue("$now", Ts(now));
            update.Parameters.AddWithValue("$id", userId.ToString("D"));
            update.Parameters.AddWithValue("$expected", currentRevision);
            if (await update.ExecuteNonQueryAsync(cancellationToken) == 0)
            {
                transaction.Rollback();
                return new LayoutPutResult { Status = LayoutPutStatus.Conflict, Current = await ReadLayoutAsync(connection, null, userId, cancellationToken) };
            }
        }

        transaction.Commit();
        return new LayoutPutResult
        {
            Status = LayoutPutStatus.Saved,
            Current = new LayoutDocument { UserId = userId, Json = json, Revision = newRevision, UpdatedAt = now }
        };
    }

    private static SqliteCommand Command(SqliteConnection connection, SqliteTransaction? transaction, string sql, params (string Name, object? Value)[] args)
    {
        var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        foreach (var (name, value) in args) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return command;
    }

    private static async Task<PreferenceDocument?> ReadPreferencesAsync(SqliteConnection connection, SqliteTransaction? transaction, Guid id, CancellationToken cancellationToken)
    {
        await using var command = Command(connection, transaction,
            "SELECT json,revision,updated_at FROM meowvos_preferences WHERE user_id=$id;", ("$id", id.ToString("D")));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new PreferenceDocument { UserId = id, Json = reader.GetString(0), Revision = reader.GetInt64(1), UpdatedAt = ParseTime(reader.GetString(2)) }
            : null;
    }

    private static async Task<LayoutDocument?> ReadLayoutAsync(SqliteConnection connection, SqliteTransaction? transaction, Guid userId, CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT user_id, json, revision, updated_at FROM meowvos_layouts WHERE user_id=$id;";
        command.Parameters.AddWithValue("$id", userId.ToString("D"));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;
        return new LayoutDocument
        {
            UserId = Guid.Parse(reader.GetString(0)),
            Json = reader.GetString(1),
            Revision = reader.GetInt64(2),
            UpdatedAt = ParseTime(reader.GetString(3))
        };
    }

    private static string Ts(DateTimeOffset value)
    {
        return value.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
    }

    private static DateTimeOffset ParseTime(string value)
    {
        return DateTimeOffset.Parse(value, CultureInfo.InvariantCulture);
    }
}