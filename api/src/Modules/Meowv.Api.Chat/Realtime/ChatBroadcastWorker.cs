using Microsoft.AspNetCore.SignalR;

namespace Meowv.Api.Chat.Realtime;

internal sealed class ChatBroadcastWorker(
    ChatBroadcastQueue queue,
    IHubContext<ChatHub> hub,
    ChatPresenceService presence,
    ILogger<ChatBroadcastWorker> logger) : BackgroundService
{
    internal TimeSpan SendTimeout { get; set; } = TimeSpan.FromSeconds(3);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await foreach (var item in queue.ReadAllAsync(stoppingToken))
                try
                {
                    var connections = presence.ConnectionIds;
                    var sends = connections.Select(async connection =>
                    {
                        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stoppingToken);
                        timeout.CancelAfter(SendTimeout);
                        if (!await presence.IsActiveAsync(connection, timeout.Token)) return;
                        var sending = hub.Clients.Client(connection).SendCoreAsync(item.Event, [item.Payload], timeout.Token);
                        try
                        {
                            await sending.WaitAsync(timeout.Token);
                        }
                        catch (Exception error)
                        {
                            _ = sending.ContinueWith(task => { _ = task.Exception; }, TaskContinuationOptions.OnlyOnFaulted | TaskContinuationOptions.ExecuteSynchronously);
                            if (stoppingToken.IsCancellationRequested) return;
                            ChatDiagnostics.Failure(logger, error, item.Event, item.CorrelationId);
                            presence.AbortConnection(connection);
                        }
                    });
                    await Task.WhenAll(sends);
                }
                catch (Exception error)
                {
                    ChatDiagnostics.Failure(logger, error, item.Event, item.CorrelationId);
                }
                finally
                {
                    queue.Release();
                }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
        finally
        {
            queue.StopAccepting();
            queue.DiscardPending();
        }
    }

    public override Task StopAsync(CancellationToken cancellationToken)
    {
        queue.StopAccepting();
        return base.StopAsync(cancellationToken);
    }
}