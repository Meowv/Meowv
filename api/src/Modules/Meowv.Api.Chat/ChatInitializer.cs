namespace Meowv.Api.Chat;

internal sealed class ChatInitializer(
    IServiceProvider services,
    ChatOptions options,
    IOptions<ApiCorsOptions> cors,
    ChatRuntime runtime,
    ILogger<ChatInitializer> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            options.Validate();
            if (cors.Value.AllowedOrigins.Length == 0 || !ApiCorsOptions.IsValid(cors.Value))
                throw new InvalidOperationException("启用 Chat 需要配置 Cors:AllowedOrigins。");

            services.GetRequiredService<MessageStore>().Initialize();
            runtime.SetState(ModuleState.Ready);
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            runtime.SetState(ModuleState.Faulted);
            ChatDiagnostics.Failure(logger, error, "initialize", ChatDiagnostics.CorrelationId);
        }

        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        runtime.SetState(ModuleState.Stopping);
        return Task.CompletedTask;
    }
}