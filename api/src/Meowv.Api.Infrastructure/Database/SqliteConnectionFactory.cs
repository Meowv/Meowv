using Microsoft.Data.Sqlite;

namespace Meowv.Api.Infrastructure.Database;

public sealed class SqliteConnectionFactory
{
    private readonly string _connectionString;
    private readonly Lock _initialize = new();
    private volatile bool _journalConfigured;

    public SqliteConnectionFactory(IConfiguration configuration, ApiPaths paths)
    {
        var configured = configuration.GetConnectionString("DefaultConnection");
        var builder = string.IsNullOrWhiteSpace(configured)
            ? new SqliteConnectionStringBuilder { DataSource = Path.Combine(configuration["Storage:RootPath"] ?? ".", "api.db") }
            : new SqliteConnectionStringBuilder(configured);
        if (string.IsNullOrWhiteSpace(builder.DataSource) || builder.DataSource == ":memory:" ||
            builder.DataSource.StartsWith("file:", StringComparison.OrdinalIgnoreCase) || builder.Mode == SqliteOpenMode.Memory)
            throw new InvalidOperationException("数据库必须配置为持久化文件路径。");

        builder.DataSource = paths.Resolve(builder.DataSource);
        Directory.CreateDirectory(Path.GetDirectoryName(builder.DataSource)!);
        _connectionString = Configure(builder);
    }

    public SqliteConnectionFactory(string connectionString)
    {
        _connectionString = Configure(new SqliteConnectionStringBuilder(connectionString));
    }

    public SqliteConnection OpenConnection()
    {
        var connection = new SqliteConnection(_connectionString);
        try
        {
            connection.Open();
            using var command = connection.CreateCommand();
            lock (_initialize)
            {
                if (!_journalConfigured)
                {
                    lock (_initialize)
                    {
                        if (!_journalConfigured)
                        {
                            command.CommandText = "PRAGMA journal_mode=WAL;";
                            command.ExecuteScalar();
                            _journalConfigured = true;
                        }
                    }
                }
            }

            command.CommandText = "PRAGMA synchronous=NORMAL;";
            command.ExecuteNonQuery();
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    private static string Configure(SqliteConnectionStringBuilder builder)
    {
        builder.ForeignKeys = true;
        if (!builder.ShouldSerialize("Default Timeout")) builder.DefaultTimeout = 5;
        return builder.ToString();
    }
}