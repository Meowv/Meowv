using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioAccountStore(StudioDatabase database) : IStudioStore
{
    public const int ChallengeRetentionHours = 24;

    public async Task<StudioUser?> FindUserByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        return await ReadUserAsync(connection, null, id.ToString("D"), cancellationToken);
    }

    public async Task<Guid?> FindSessionUserAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = Command(connection, null, """
                                                            SELECT user_id FROM studio_sessions WHERE token_hash=$token AND expires_at>$now AND revoked_at IS NULL;
                                                            """, ("$token", tokenHash), ("$now", Ts(now)));
        return await command.ExecuteScalarAsync(cancellationToken) is string id ? Guid.Parse(id) : null;
    }

    public async Task RevokeSessionAsync(string tokenHash, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = Command(connection, null, """
                                                            UPDATE studio_sessions SET revoked_at=$now WHERE token_hash=$token AND revoked_at IS NULL;
                                                            """, ("$token", tokenHash), ("$now", Ts(now)));
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public async Task<bool> ReserveChallengeAsync(StudioLoginChallenge challenge, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        await using var prune = Command(connection, transaction,
            "DELETE FROM studio_login_challenges WHERE created_at<$cutoff;",
            ("$cutoff", Ts(challenge.CreatedAt.AddHours(-ChallengeRetentionHours))));
        await prune.ExecuteNonQueryAsync(cancellationToken);
        await using var insert = Command(connection, transaction, """
                                                                  INSERT INTO studio_login_challenges(id,email,purpose,user_id,code_hash,created_at,expires_at,delivery)
                                                                  SELECT $id,$email,$purpose,$user,$hash,$now,$expires,'sending'
                                                                  WHERE ($user IS NULL OR EXISTS(SELECT 1 FROM studio_users WHERE id=$user AND email=$email))
                                                                    AND NOT EXISTS(SELECT 1 FROM studio_login_challenges WHERE email=$email AND created_at>$cooldown)
                                                                    AND (SELECT COUNT(*) FROM studio_login_challenges WHERE email=$email AND created_at>$hour)<5;
                                                                  """, ("$id", challenge.Id.ToString("D")), ("$email", challenge.Email), ("$purpose", challenge.Purpose),
            ("$user", challenge.UserId?.ToString("D")), ("$hash", challenge.CodeHash), ("$now", Ts(challenge.CreatedAt)),
            ("$expires", Ts(challenge.ExpiresAt)), ("$cooldown", Ts(challenge.CreatedAt.AddSeconds(-60))),
            ("$hour", Ts(challenge.CreatedAt.AddHours(-1))));
        var reserved = await insert.ExecuteNonQueryAsync(cancellationToken) == 1;
        transaction.Commit();
        return reserved;
    }

    public async Task<bool> FinishDeliveryAsync(StudioLoginChallenge challenge, bool sent, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        await using var delivery = Command(connection, transaction, """
                                                                    UPDATE studio_login_challenges SET delivery=$delivery WHERE id=$id AND delivery='sending';
                                                                    """, ("$id", challenge.Id.ToString("D")), ("$delivery", sent ? "sent" : "failed"));
        if (await delivery.ExecuteNonQueryAsync(cancellationToken) != 1) return false;
        if (sent)
        {
            await using var supersede = Command(connection, transaction, """
                                                                         UPDATE studio_login_challenges SET invalidated_at=$now
                                                                         WHERE email=$email AND purpose=$purpose AND id<>$id AND created_at<$now
                                                                           AND consumed_at IS NULL AND invalidated_at IS NULL;
                                                                         """, ("$id", challenge.Id.ToString("D")), ("$email", challenge.Email),
                ("$purpose", challenge.Purpose), ("$now", Ts(challenge.CreatedAt)));
            await supersede.ExecuteNonQueryAsync(cancellationToken);
        }

        transaction.Commit();
        return true;
    }

    public async Task<StudioChallengeResult?> ConsumeChallengeAsync(Guid id, Guid? userId, string hash,
        string? token, string? tokenHash, DateTimeOffset now, DateTimeOffset sessionExpiry, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        var challengeId = id.ToString("D");
        var owner = userId?.ToString("D");
        var nowText = Ts(now);
        string email;
        string storedHash;
        await using (var lookup = Command(connection, transaction, """
                                                                   SELECT email,code_hash FROM studio_login_challenges AS challenge
                                                                    WHERE id=$id AND purpose=$purpose AND user_id IS $user AND delivery='sent'
                                                                      AND expires_at>$now AND consumed_at IS NULL AND invalidated_at IS NULL AND attempts<5
                                                                      AND (SELECT COALESCE(SUM(other.attempts),0) FROM studio_login_challenges AS other
                                                                           WHERE other.email=challenge.email AND other.created_at>$hour)<25;
                                                                   """, ("$id", challengeId), ("$purpose", userId is null ? "login" : "delete"),
                         ("$user", owner), ("$now", nowText), ("$hour", Ts(now.AddHours(-1)))))
        {
            await using var reader = await lookup.ExecuteReaderAsync(cancellationToken);
            if (!await reader.ReadAsync(cancellationToken)) return null;
            email = reader.GetString(0);
            storedHash = reader.GetString(1);
        }

        if (!CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(storedHash), Encoding.ASCII.GetBytes(hash)))
        {
            await using var attempted = Command(connection, transaction,
                "UPDATE studio_login_challenges SET attempts=attempts+1 WHERE id=$id;", ("$id", challengeId));
            await attempted.ExecuteNonQueryAsync(cancellationToken);
            transaction.Commit();
            return null;
        }

        await using var consume = Command(connection, transaction,
            "UPDATE studio_login_challenges SET consumed_at=$now WHERE id=$id;", ("$now", nowText), ("$id", challengeId));
        await consume.ExecuteNonQueryAsync(cancellationToken);

        if (owner is not null)
        {
            var deleted = await ReadUserAsync(connection, transaction, owner, cancellationToken);
            if (deleted is null || deleted.Email != email) return null;
            await using var delete = Command(connection, transaction, """
                                                                      DELETE FROM studio_login_challenges WHERE email=$email;
                                                                      DELETE FROM studio_users WHERE id=$user;
                                                                      """, ("$email", email), ("$user", owner));
            await delete.ExecuteNonQueryAsync(cancellationToken);
            transaction.Commit();
            return new StudioChallengeResult(deleted, null, deleted.AvatarPath);
        }

        await using var create = Command(connection, transaction, """
                                                                  INSERT INTO studio_users(id,email,created_at) VALUES($id,$email,$now) ON CONFLICT(email) DO NOTHING;
                                                                  SELECT id FROM studio_users WHERE email=$email;
                                                                  """, ("$id", Guid.CreateVersion7().ToString("D")), ("$email", email), ("$now", nowText));
        var identity = (string)(await create.ExecuteScalarAsync(cancellationToken))!;
        var user = (await ReadUserAsync(connection, transaction, identity, cancellationToken))!;
        await using var session = Command(connection, transaction, """
                                                                   INSERT INTO studio_sessions(token_hash,user_id,created_at,expires_at) VALUES($token,$user,$now,$expires);
                                                                   """, ("$token", tokenHash), ("$user", identity), ("$now", nowText), ("$expires", Ts(sessionExpiry)));
        await session.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return new StudioChallengeResult(user, token);
    }

    public async Task<(string? PreviousPath, long Revision)?> SetAvatarAsync(Guid userId, string? path, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        var id = userId.ToString("D");
        var user = await ReadUserAsync(connection, transaction, id, cancellationToken);
        if (user is null) return null;
        await using var update = Command(connection, transaction, """
                                                                  UPDATE studio_users SET avatar_path=$path, avatar_revision=avatar_revision+1 WHERE id=$id;
                                                                  """, ("$path", path), ("$id", id));
        await update.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return (user.AvatarPath, user.AvatarRevision + 1);
    }

    public async Task<StudioPreferences?> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        return await ReadPreferencesAsync(connection, null, userId, cancellationToken);
    }

    public async Task<(bool Saved, StudioPreferences? Current)> PutPreferencesAsync(
        StudioPreferences document, long expectedRevision, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);
        var current = await ReadPreferencesAsync(connection, transaction, document.UserId, cancellationToken);
        if ((current?.Revision ?? 0) != expectedRevision) return (false, current);

        document.Revision = expectedRevision + 1;
        await using var command = Command(connection, transaction, """
                                                                   INSERT INTO studio_preferences(user_id,json,revision,updated_at) VALUES($id,$json,$revision,$now)
                                                                   ON CONFLICT(user_id) DO UPDATE SET json=excluded.json,revision=excluded.revision,updated_at=excluded.updated_at;
                                                                   """, ("$id", document.UserId.ToString("D")), ("$json", document.Json), ("$revision", document.Revision), ("$now", Ts(document.UpdatedAt)));
        await command.ExecuteNonQueryAsync(cancellationToken);
        transaction.Commit();
        return (true, document);
    }

    public async Task<StudioSetupStatsResponse> GetStatsAsync(DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = Command(connection, null, """
                                                            WITH RECURSIVE items(value) AS (
                                                              SELECT item.value FROM studio_layouts, json_each(studio_layouts.json,'$.pages') page, json_each(page.value) item
                                                              UNION ALL
                                                              SELECT child.value FROM items, json_each(items.value,'$.children') child
                                                            ), codes AS (SELECT * FROM studio_login_challenges WHERE created_at>=$cutoff)
                                                            SELECT (SELECT COUNT(*) FROM studio_users),
                                                                   (SELECT COUNT(*) FROM studio_users WHERE avatar_path IS NOT NULL),
                                                                   (SELECT COUNT(*) FROM studio_sessions),
                                                                   (SELECT COUNT(*) FROM studio_sessions WHERE revoked_at IS NULL AND expires_at>$now),
                                                                   (SELECT COUNT(*) FROM studio_sessions WHERE revoked_at IS NULL AND expires_at<=$now),
                                                                   (SELECT COUNT(*) FROM studio_sessions WHERE revoked_at IS NOT NULL),
                                                                   (SELECT COUNT(*) FROM codes WHERE delivery='sent'),
                                                                   (SELECT COUNT(*) FROM codes WHERE delivery='failed'),
                                                                   (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND invalidated_at IS NULL AND expires_at>$now AND attempts<5),
                                                                   (SELECT COUNT(*) FROM codes WHERE consumed_at IS NOT NULL),
                                                                   (SELECT COUNT(*) FROM codes WHERE delivery='sent' AND consumed_at IS NULL AND expires_at<=$now),
                                                                   (SELECT COUNT(*) FROM studio_layouts),
                                                                   (SELECT COUNT(*) FROM items),
                                                                   (SELECT COUNT(*) FROM studio_preferences),
                                                                   (SELECT COUNT(*) FROM studio_backgrounds),
                                                                   (SELECT COALESCE(SUM(length(content)),0) FROM studio_backgrounds);
                                                            """, ("$now", Ts(now)), ("$cutoff", Ts(now.AddHours(-ChallengeRetentionHours))));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        await reader.ReadAsync(cancellationToken);
        return new StudioSetupStatsResponse(reader.GetInt64(0), reader.GetInt64(1), reader.GetInt64(2), reader.GetInt64(3),
            reader.GetInt64(4), reader.GetInt64(5), reader.GetInt64(6), reader.GetInt64(7), reader.GetInt64(8),
            reader.GetInt64(9), reader.GetInt64(10), reader.GetInt64(11), reader.GetInt64(12), reader.GetInt64(13),
            reader.GetInt64(14), reader.GetInt64(15), ChallengeRetentionHours);
    }

    public async Task<StudioLayout?> GetLayoutAsync(Guid userId, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = "SELECT user_id, json, revision, updated_at FROM studio_layouts WHERE user_id=$id;";
        command.Parameters.AddWithValue("$id", userId.ToString("D"));

        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;

        return new StudioLayout
        {
            UserId = Guid.Parse(reader.GetString(0)),
            Json = reader.GetString(1),
            Revision = reader.GetInt64(2),
            UpdatedAt = ParseTime(reader.GetString(3))
        };
    }

    public async Task<StudioLayoutPutResult> PutLayoutAsync(Guid userId, string json, long expectedRevision, DateTimeOffset now, CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var transaction = connection.BeginTransaction(IsolationLevel.Serializable, false);

        var current = await ReadLayoutAsync(connection, transaction, userId, cancellationToken);
        var currentRevision = current?.Revision ?? 0;

        if (currentRevision != expectedRevision)
        {
            transaction.Rollback();
            return new StudioLayoutPutResult { Status = StudioLayoutPutStatus.Conflict, Current = current };
        }

        var newRevision = currentRevision + 1;

        if (current is null)
        {
            try
            {
                await using var insert = connection.CreateCommand();
                insert.Transaction = transaction;
                insert.CommandText = "INSERT INTO studio_layouts (user_id, json, revision, updated_at) VALUES ($id, $json, 1, $now);";
                insert.Parameters.AddWithValue("$id", userId.ToString("D"));
                insert.Parameters.AddWithValue("$json", json);
                insert.Parameters.AddWithValue("$now", Ts(now));
                await insert.ExecuteNonQueryAsync(cancellationToken);
            }
            catch (SqliteException ex) when (ex.SqliteErrorCode == 19)
            {
                transaction.Rollback();
                var latest = await ReadLayoutAsync(connection, null, userId, cancellationToken);
                return new StudioLayoutPutResult { Status = StudioLayoutPutStatus.Conflict, Current = latest };
            }
        }
        else
        {
            await using var update = connection.CreateCommand();
            update.Transaction = transaction;
            update.CommandText = """
                                 UPDATE studio_layouts SET json=$json, revision=$revision, updated_at=$now
                                  WHERE user_id=$id AND revision=$expected;
                                 """;
            update.Parameters.AddWithValue("$json", json);
            update.Parameters.AddWithValue("$revision", newRevision);
            update.Parameters.AddWithValue("$now", Ts(now));
            update.Parameters.AddWithValue("$id", userId.ToString("D"));
            update.Parameters.AddWithValue("$expected", currentRevision);
            if (await update.ExecuteNonQueryAsync(cancellationToken) == 0)
            {
                transaction.Rollback();
                var latest = await ReadLayoutAsync(connection, null, userId, cancellationToken);
                return new StudioLayoutPutResult { Status = StudioLayoutPutStatus.Conflict, Current = latest };
            }
        }

        transaction.Commit();
        return new StudioLayoutPutResult
        {
            Status = StudioLayoutPutStatus.Saved,
            Current = new StudioLayout { UserId = userId, Json = json, Revision = newRevision, UpdatedAt = now }
        };
    }

    private static SqliteCommand Command(SqliteConnection connection, SqliteTransaction? transaction,
        string sql, params (string Name, object? Value)[] args)
    {
        var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = sql;
        foreach (var (name, value) in args) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return command;
    }

    private static async Task<StudioUser?> ReadUserAsync(SqliteConnection connection, SqliteTransaction? transaction,
        string id, CancellationToken cancellationToken)
    {
        await using var command = Command(connection, transaction,
            "SELECT id,email,created_at,avatar_path,avatar_revision FROM studio_users WHERE id=$id;", ("$id", id));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new StudioUser(Guid.Parse(reader.GetString(0)), reader.GetString(1), ParseTime(reader.GetString(2)),
                reader.IsDBNull(3) ? null : reader.GetString(3), reader.GetInt64(4))
            : null;
    }

    private static async Task<StudioPreferences?> ReadPreferencesAsync(SqliteConnection connection,
        SqliteTransaction? transaction, Guid id, CancellationToken cancellationToken)
    {
        await using var command = Command(connection, transaction,
            "SELECT json,revision,updated_at FROM studio_preferences WHERE user_id=$id;", ("$id", id.ToString("D")));
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await reader.ReadAsync(cancellationToken)
            ? new StudioPreferences { UserId = id, Json = reader.GetString(0), Revision = reader.GetInt64(1), UpdatedAt = ParseTime(reader.GetString(2)) }
            : null;
    }

    private static async Task<StudioLayout?> ReadLayoutAsync(SqliteConnection connection, SqliteTransaction? transaction, Guid userId, CancellationToken cancellationToken)
    {
        await using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = "SELECT user_id, json, revision, updated_at FROM studio_layouts WHERE user_id=$id;";
        command.Parameters.AddWithValue("$id", userId.ToString("D"));

        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) return null;

        return new StudioLayout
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
        return DateTimeOffset.Parse(value, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind);
    }
}