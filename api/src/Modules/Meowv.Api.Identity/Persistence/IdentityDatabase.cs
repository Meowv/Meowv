using Microsoft.Data.Sqlite;

namespace Meowv.Api.Identity.Persistence;

internal sealed partial class IdentityDatabase(SqliteConnectionFactory database, ILogger<IdentityDatabase> logger)
{
    private readonly Lock _sync = new();
    private bool _initialized;

    public void Initialize()
    {
        lock (_sync)
        {
            if (_initialized) return;

            database.Migrate(IdentitySchema.Owner, new DatabaseMigration(IdentitySchema.Version, IdentitySchema.Ddl));

            _initialized = true;
            LogInitialized();
        }
    }

    public SqliteConnection OpenConnection()
    {
        Initialize();
        return database.OpenConnection();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Identity schema ready.")]
    private partial void LogInitialized();
}
