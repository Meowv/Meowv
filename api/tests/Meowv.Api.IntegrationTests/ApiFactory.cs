using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Configuration;

namespace Meowv.Api.IntegrationTests;

/// <summary>
/// 以真实宿主启动 API，使用临时 SQLite 目录与固定管理密钥；
/// 只启用 Identity，其余模块关闭，避免测试依赖 FFmpeg、SMTP 或上游网络。
/// </summary>
public sealed class ApiFactory : WebApplicationFactory<Program>
{
    public const string ManagementToken = "integration-test-bootstrap-token-0123456789abcdef";

    private readonly string _root = Path.Combine(Path.GetTempPath(), "meowv-it-" + Guid.NewGuid().ToString("N"));

    public string StorageRoot => _root;

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        Directory.CreateDirectory(_root);
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, configuration) =>
        {
            configuration.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Storage:RootPath"] = _root,
                ["Security:BootstrapToken"] = ManagementToken,
                ["Cors:AllowedOrigins:0"] = "http://localhost",
                ["Modules:Identity:Enabled"] = "true",
                ["Modules:MeowvOS:Enabled"] = "false",
                ["Modules:Music:Enabled"] = "false",
                ["Modules:Chat:Enabled"] = "false",
                ["Modules:Camera:Enabled"] = "false"
            });
        });
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (!disposing) return;
        SqliteConnection.ClearAllPools();
        try
        {
            Directory.Delete(_root, true);
        }
        catch (IOException)
        {
        }
    }
}
