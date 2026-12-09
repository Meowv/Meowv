namespace Meowv.Api.Infrastructure.Database;

public static class DatabaseMigrator
{
    public static void Migrate(this SqliteConnectionFactory database, string owner, params DatabaseMigration[] migrations)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(owner);
        ArgumentOutOfRangeException.ThrowIfZero(migrations.Length);
        var first = migrations[0].Version;
        ArgumentOutOfRangeException.ThrowIfLessThan(first, 1);
        for (var index = 0; index < migrations.Length; index++)
            if (migrations[index].Version != (long)first + index)
                throw new ArgumentException("迁移必须按连续版本登记。", nameof(migrations));

        using var connection = database.OpenConnection();
        // Obtain the write lock before reading the version so concurrent startups cannot both apply a migration.
        using var transaction = connection.BeginTransaction(false);
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
                              CREATE TABLE IF NOT EXISTS schema_migrations (
                                  owner TEXT PRIMARY KEY, version INTEGER NOT NULL, applied_at TEXT NOT NULL
                              );
                              """;
        command.ExecuteNonQuery();
        command.CommandText = "SELECT version FROM schema_migrations WHERE owner = $owner;";
        command.Parameters.AddWithValue("$owner", owner);
        var current = command.ExecuteScalar() switch
        {
            null => (long?)null,
            long value => value,
            _ => throw new InvalidOperationException("数据库迁移记录中的版本无效。")
        };
        var latest = migrations[^1].Version;
        if (current is { } version && (version < first || version > latest))
            throw new ApiDatabaseSchemaException(owner, latest, version);

        foreach (var migration in migrations)
        {
            if (current is { } applied && migration.Version <= applied) continue;

            command.Parameters.Clear();
            command.CommandText = migration.Sql;
            command.ExecuteNonQuery();
            command.CommandText = """
                                  INSERT INTO schema_migrations(owner, version, applied_at) VALUES($owner, $version, $now)
                                  ON CONFLICT(owner) DO UPDATE SET version = excluded.version, applied_at = excluded.applied_at;
                                  """;
            command.Parameters.AddWithValue("$owner", owner);
            command.Parameters.AddWithValue("$version", migration.Version);
            command.Parameters.AddWithValue("$now", DateTimeOffset.UtcNow.ToString("O"));
            command.ExecuteNonQuery();
        }

        transaction.Commit();
    }
}