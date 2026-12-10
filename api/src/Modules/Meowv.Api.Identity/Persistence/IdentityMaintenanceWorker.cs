namespace Meowv.Api.Identity.Persistence;

/// <summary>定期清理过期验证码与已结束会话；不触碰有效会话与账户数据。</summary>
internal sealed partial class IdentityMaintenanceWorker(
    IServiceProvider services,
    TimeProvider clock,
    ILogger<IdentityMaintenanceWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromHours(1);
    private static readonly TimeSpan StartupDelay = TimeSpan.FromMinutes(1);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(StartupDelay, clock, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        using var timer = new PeriodicTimer(Interval, clock);
        do
        {
            try
            {
                var removed = await services.GetRequiredService<IdentityStore>().PurgeAsync(clock.GetUtcNow(), stoppingToken);
                if (removed > 0) LogPurged(removed);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogWarning("身份数据清理失败，类型 {ErrorType}。", error.GetType().Name);
            }
        } while (await timer.WaitForNextTickAsync(stoppingToken).ConfigureAwait(false));
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Identity 已清理 {Count} 条过期验证码或会话记录。")]
    private partial void LogPurged(int count);
}
