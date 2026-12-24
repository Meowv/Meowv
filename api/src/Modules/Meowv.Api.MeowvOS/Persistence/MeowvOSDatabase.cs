using Microsoft.Data.Sqlite;

namespace Meowv.Api.MeowvOS.Persistence;

internal sealed partial class MeowvOSDatabase(SqliteConnectionFactory database, ApiPaths paths, ILogger<MeowvOSDatabase> logger)
{
    private readonly Lock _sync = new();
    private bool _initialized;

    public void Initialize()
    {
        lock (_sync)
        {
            if (_initialized) return;

            database.Migrate(MeowvOSSchema.Owner, new DatabaseMigration(MeowvOSSchema.Version, MeowvOSSchema.Ddl));
            using var connection = database.OpenConnection();
            CatalogSeed.ImportOnce(connection, paths);

            _initialized = true;
            LogInitialized();
        }
    }

    public SqliteConnection OpenConnection()
    {
        return database.OpenConnection();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "MeowvOS schema ready.")]
    private partial void LogInitialized();
}