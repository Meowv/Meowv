using System.Globalization;
using System.Net;
using System.Net.Mail;

namespace Meowv.Api.Modules.OS.Infrastructure.Identity;

public sealed partial class OSSmtpEmailSender(OSSmtpOptions options, ILogger<OSSmtpEmailSender> logger) : IOSEmailSender
{
    public bool IsConfigured => options.IsConfigured;

    public async Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken)
    {
        if (!IsConfigured) throw new InvalidOperationException("SMTP is not configured.");

        using var mail = new MailMessage();
        mail.From = new MailAddress(options.From, options.FromName ?? "MeowvOS");
        var messageDomain = new IdnMapping().GetAscii(mail.From.Host);
        mail.Headers.Add("Message-ID", $"<{Guid.NewGuid():N}@{messageDomain}>");
        mail.Subject = "MeowvOS 验证码";
        mail.Body = $"您的 MeowvOS 验证码是 {code}，5 分钟内有效。";
        mail.To.Add(new MailAddress(email));

        using var client = new SmtpClient(options.Host, options.Port);
        client.EnableSsl = string.Equals(options.Security, "StartTls", StringComparison.OrdinalIgnoreCase);
        client.DeliveryMethod = SmtpDeliveryMethod.Network;

        if (!string.IsNullOrEmpty(options.Username))
            client.Credentials = new NetworkCredential(options.Username, options.Password ?? string.Empty);

        await client.SendMailAsync(mail, cancellationToken);
        LogSent(deleting ? "delete" : "login");
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Sent MeowvOS {Purpose} email.")]
    private partial void LogSent(string purpose);
}