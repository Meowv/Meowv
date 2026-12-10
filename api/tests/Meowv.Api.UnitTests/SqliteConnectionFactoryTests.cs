using Meowv.Api.Infrastructure.Database;
using Microsoft.Data.Sqlite;
using Xunit;

namespace Meowv.Api.UnitTests;

public sealed class SqliteConnectionFactoryTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "meowv-db-" + Guid.NewGuid().ToString("N"));

    public SqliteConnectionFactoryTests()
    {
        Directory.CreateDirectory(_directory);
    }

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(_directory, true);
        }
        catch (IOException)
        {
            // 临时目录清理失败不影响测试结论。
        }
    }

    private string DbPath(string name = "test.db")
    {
        return Path.Combine(_directory, name);
    }

    [Fact]
    public void RejectsInMemoryDatabase()
    {
        Assert.Throws<InvalidOperationException>(() => new SqliteConnectionFactory("Data Source=:memory:"));
        Assert.Throws<InvalidOperationException>(() => new SqliteConnectionFactory("Data Source=file::memory:"));
    }

    [Fact]
    public void EnablesWalAndForeignKeys()
    {
        var factory = new SqliteConnectionFactory($"Data Source={DbPath()};Pooling=False");

        using var connection = factory.OpenConnection();
        using var command = connection.CreateCommand();

        command.CommandText = "PRAGMA journal_mode;";
        var mode = command.ExecuteScalar() as string;
        Assert.NotNull(mode);
        Assert.Equal("wal", mode, ignoreCase: true);

        command.CommandText = "PRAGMA foreign_keys;";
        Assert.Equal(1L, command.ExecuteScalar());
    }

    [Fact]
    public void MigrationRejectsVersionAheadOfBaseline()
    {
        var factory = new SqliteConnectionFactory($"Data Source={DbPath()};Pooling=False");
        factory.Migrate("sample", new DatabaseMigration(1, "CREATE TABLE sample_a(id INTEGER PRIMARY KEY);"));

        // 旧库版本高于程序基线时必须拒绝，不能静默跳过。
        using (var connection = factory.OpenConnection())
        using (var command = connection.CreateCommand())
        {
            command.CommandText = "UPDATE schema_migrations SET version = 2 WHERE owner = 'sample';";
            command.ExecuteNonQuery();
        }

        Assert.Throws<ApiDatabaseSchemaException>(() =>
            factory.Migrate("sample", new DatabaseMigration(1, "CREATE TABLE sample_a(id INTEGER PRIMARY KEY);")));
    }

    [Fact]
    public void MigrationIsIdempotentForSameBaseline()
    {
        var factory = new SqliteConnectionFactory($"Data Source={DbPath()};Pooling=False");
        var migration = new DatabaseMigration(1, "CREATE TABLE sample_b(id INTEGER PRIMARY KEY);");

        factory.Migrate("sample", migration);
        factory.Migrate("sample", migration);

        using var connection = factory.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT version FROM schema_migrations WHERE owner = 'sample';";
        Assert.Equal(1L, command.ExecuteScalar());
    }
}
