
namespace Meowv.Api.Modules.OS.Infrastructure.Shared;

public sealed class OSInitializationService(OSDatabase database, OSOptions options) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (options.Enabled) database.Initialize();
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        return Task.CompletedTask;
    }
}