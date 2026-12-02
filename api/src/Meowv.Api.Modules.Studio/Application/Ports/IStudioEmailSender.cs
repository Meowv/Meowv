namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioEmailSender
{
    bool IsConfigured { get; }
    Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken);
}