namespace Meowv.Api.MeowvOS.Persistence;

internal sealed class MeowvOSInitialization(IServiceProvider services, MeowvOSOptions options, ILogger<MeowvOSInitialization> logger) : IHostedService
{
    private volatile ModuleState _state = ModuleState.Initializing;
    public ModuleState State => options.BindingFailed ? ModuleState.Faulted : !options.Enabled ? ModuleState.Disabled : _state;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (options.BindingFailed)
        {
            logger.LogError("MeowvOS 初始化失败，请检查 Modules:MeowvOS 配置。");
            return Task.CompletedTask;
        }

        if (!options.Enabled) return Task.CompletedTask;

        cancellationToken.ThrowIfCancellationRequested();
        try
        {
            services.GetRequiredService<MeowvOSDatabase>().Initialize();
            _state = ModuleState.Ready;
        }
        catch (Exception error) when (!cancellationToken.IsCancellationRequested)
        {
            _state = ModuleState.Faulted;
            logger.LogError("MeowvOS 初始化失败，类型 {ErrorType}。", error.GetType().Name);
        }

        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _state = ModuleState.Stopping;
        return Task.CompletedTask;
    }
}