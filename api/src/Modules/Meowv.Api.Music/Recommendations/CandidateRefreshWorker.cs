namespace Meowv.Api.Music.Recommendations;

internal sealed class CandidateRefreshWorker(
    MusicRuntime runtime,
    MusicCandidatePool pool,
    TimeProvider clock,
    ILogger<CandidateRefreshWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var nextRefresh = DateTimeOffset.MinValue;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(10), clock);
        try
        {
            while (await timer.WaitForNextTickAsync(stoppingToken))
            {
                var now = clock.GetUtcNow();
                if (!runtime.Available || !pool.HasRecentDemand(now) || now < nextRefresh) continue;
                nextRefresh = now + MusicCandidatePool.RefreshInterval;
                try
                {
                    await pool.RefreshAsync(now, stoppingToken);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning("滚动音乐候选刷新失败，错误类型 {ErrorType}。", error.GetType().Name);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }
}