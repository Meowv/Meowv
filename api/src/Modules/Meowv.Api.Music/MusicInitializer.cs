namespace Meowv.Api.Music;

internal sealed class MusicInitializer(
    IServiceProvider services,
    MusicRuntime runtime,
    MusicOptions options,
    ILogger<MusicInitializer> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!runtime.Configured) return Task.CompletedTask;
        cancellationToken.ThrowIfCancellationRequested();

        var state = InitializeDependency(() => services.GetRequiredService<MusicChartStore>().Initialize());
        if (options.RollingRecommendationsEnabled)
            state &= InitializeDependency(() => services.GetRequiredService<MusicCandidateStore>().Initialize());
        if (options.Providers.QQMusicMemberEnabled)
            state &= InitializeDependency(() =>
            {
                var store = services.GetRequiredService<QQSessionStore>();
                if (!store.Configured) throw new InvalidOperationException("QQ 会话密钥未配置。");
                store.Initialize();
            });
        runtime.SetState(state ? ModuleState.Ready : ModuleState.Degraded);
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        runtime.SetState(ModuleState.Stopping);
        return Task.CompletedTask;
    }

    private bool InitializeDependency(Action initialize)
    {
        try
        {
            initialize();
            return true;
        }
        catch (Exception error)
        {
            logger.LogWarning("音乐可选依赖初始化失败，类型 {ErrorType}。", error.GetType().Name);
            return false;
        }
    }
}