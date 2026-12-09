namespace Meowv.Api.Modules.OS.Identity.Application.Ports;

public interface IOSEmailSender
{
    bool IsConfigured { get; }
    Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken);
}