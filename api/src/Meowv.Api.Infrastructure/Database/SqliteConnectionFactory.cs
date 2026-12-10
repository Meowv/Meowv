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
        Validate(builder);

        builder.DataSource = paths.Resolve(builder.DataSource);
        Directory.CreateDirectory(Path.GetDirectoryName(builder.DataSource)!);
        _connectionString = Configure(builder);
    }

    public SqliteConnectionFactory(string connectionString)
    {
        var builder = new SqliteConnectionStringBuilder(connectionString);
        Validate(builder);
        _connectionString = Configure(builder);
    }

    /// <summary>内存库与 URI 形式无法保证持久化，两个入口都必须拒绝。</summary>
    private static void Validate(SqliteConnectionStringBuilder builder)
    {
        if (string.IsNullOrWhiteSpace(builder.DataSource) || builder.DataSource == ":memory:" ||
            builder.DataSource.StartsWith("file:", StringComparison.OrdinalIgnoreCase) || builder.Mode == SqliteOpenMode.Memory)
            throw new InvalidOperationException("数据库必须配置为持久化文件路径。");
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
                    command.CommandText = "PRAGMA journal_mode=WAL;";
                    var mode = command.ExecuteScalar() as string;
                    // 不支持 WAL 的文件系统必须显式失败，不能静默标记成功。
                    if (!string.Equals(mode, "wal", StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException($"SQLite 未能启用 WAL 日志模式（当前 {mode ?? "unknown"}），请检查数据目录所在文件系统。");
                    _journalConfigured = true;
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