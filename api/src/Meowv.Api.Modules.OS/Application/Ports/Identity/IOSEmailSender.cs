namespace Meowv.Api.Modules.OS.Application.Ports.Identity;

public interface IOSEmailSender
{
    bool IsConfigured { get; }
    Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken);
}