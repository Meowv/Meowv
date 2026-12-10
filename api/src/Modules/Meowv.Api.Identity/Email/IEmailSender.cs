namespace Meowv.Api.Identity.Email;

internal interface IEmailSender
{
    bool IsConfigured { get; }

    Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken);
}
