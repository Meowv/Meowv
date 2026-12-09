namespace Meowv.Api.ControlPlane.Auth.Infrastructure;

internal sealed class AuthInitializationService(IAccessCodeService codes) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        _ = codes.GetVersion();
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        return Task.CompletedTask;
    }
}