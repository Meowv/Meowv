using Microsoft.Data.Sqlite;

namespace Meowv.Api.Camera.Persistence;

internal sealed partial class CameraDatabase(SqliteConnectionFactory database, ILogger<CameraDatabase> logger)
{
    private readonly Lock _sync = new();
    private bool _initialized;

    public void Initialize()
    {
        lock (_sync)
        {
            if (_initialized) return;

            CameraSchemaMigration.Apply(database);

            _initialized = true;
            LogInitialized();
        }
    }

    public SqliteConnection OpenConnection()
    {
        Initialize();
        return database.OpenConnection();
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Camera schema ready.")]
    private partial void LogInitialized();
}
