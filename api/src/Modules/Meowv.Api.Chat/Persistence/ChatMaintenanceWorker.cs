namespace Meowv.Api.Chat.Persistence;

internal sealed class ChatMaintenanceWorker(
    IServiceProvider services,
    ChatOptions options,
    ChatRuntime runtime,
    ChatPresenceService presence,
    TimeProvider clock,
    ILogger<ChatMaintenanceWorker> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!runtime.Ready) return;
        var nextCleanup = DateTimeOffset.MinValue;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(15), clock);
        try
        {
            var messages = services.GetRequiredService<MessageStore>();
            do
            {
                await presence.ExpireAsync(stoppingToken);
                if (clock.GetUtcNow() < nextCleanup) continue;
                try
                {
                    var count = messages.Cleanup();
                    logger.LogInformation("Chat 已清理 {Count} 条过期记录。", count);
                    nextCleanup = clock.GetUtcNow().AddMinutes(count >= options.CleanupBatchSize ? 1 : options.CleanupMinutes);
                    runtime.SetState(ModuleState.Ready);
                }
                catch (Exception error) when (!stoppingToken.IsCancellationRequested)
                {
                    runtime.SetState(ModuleState.Degraded);
                    nextCleanup = clock.GetUtcNow().AddMinutes(1);
                    ChatDiagnostics.Failure(logger, error, "cleanup", ChatDiagnostics.CorrelationId);
                }
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        catch (Exception error) when (!stoppingToken.IsCancellationRequested)
        {
            runtime.SetState(ModuleState.Faulted);
            ChatDiagnostics.Failure(logger, error, "runtime", ChatDiagnostics.CorrelationId);
        }
    }
}