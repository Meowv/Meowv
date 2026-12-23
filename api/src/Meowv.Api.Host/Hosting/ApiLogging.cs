using System.Text;
using Serilog;
using Serilog.Debugging;
using Serilog.Events;

namespace Meowv.Api.Host.Hosting;

internal static class ApiLogging
{
    internal static void AddMeowvLogging(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection("Logging:File");
        if (!section.GetValue("Enabled", true)) return;

        var directoryName = section["Directory"] is { Length: > 0 } configured ? configured : "logs";
        var directory = Path.GetFullPath(directoryName, builder.Environment.ContentRootPath);
        var prefix = section["FileNamePrefix"] is { Length: > 0 } name ? name : "meowv-api";
        var retentionDays = Math.Max(0, section.GetValue("RetentionDays", 14));

        try
        {
            Directory.CreateDirectory(directory);
            SelfLog.Enable(Console.Error);
            var logger = new LoggerConfiguration()
                // 级别过滤统一交给 Logging:LogLevel，避免两处配置。
                .MinimumLevel.Is(LogEventLevel.Verbose)
                .Enrich.FromLogContext()
                .WriteTo.File(
                    Path.Combine(directory, prefix + "-.log"),
                    rollingInterval: RollingInterval.Day,
                    retainedFileCountLimit: retentionDays == 0 ? null : retentionDays,
                    shared: true,
                    flushToDiskInterval: TimeSpan.FromSeconds(1),
                    encoding: new UTF8Encoding(false),
                    outputTemplate: "{Timestamp:yyyy-MM-dd HH:mm:ss.fff zzz} [{Level:u3}] {SourceContext} {RequestId} {Message:lj}{NewLine}{Exception}")
                .CreateLogger();

            builder.Logging.AddSerilog(logger, dispose: true);
        }
        catch (Exception exception)
        {
            Console.Error.WriteLine($"文件日志初始化失败，仅使用控制台输出：{exception.GetType().Name}: {exception.Message}");
        }
    }
}