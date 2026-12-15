using System.Globalization;
using System.Net;
using System.Net.Mail;
using System.Net.Mime;
using System.Text;

namespace Meowv.Api.Identity.Email;

internal sealed partial class SmtpEmailSender(IOptions<SmtpOptions> configured, ILogger<SmtpEmailSender> logger) : IEmailSender
{
    public bool IsConfigured => configured.Value.IsConfigured;

    public async Task SendCodeAsync(string email, string code, bool deleting, CancellationToken cancellationToken)
    {
        var options = configured.Value;
        if (!options.IsConfigured) throw new InvalidOperationException("SMTP is not configured.");

        using var mail = new MailMessage();
        mail.From = new MailAddress(options.From, options.FromName ?? "MeowvOS");
        var messageDomain = new IdnMapping().GetAscii(mail.From.Host);
        mail.Headers.Add("Message-ID", $"<{Guid.NewGuid():N}@{messageDomain}>");
        var purpose = deleting ? "注销账号" : "登录";
        var minutes = TimeSpan.FromSeconds(IdentityService.CodeSeconds).TotalMinutes.ToString("0.#", CultureInfo.InvariantCulture);
        var hint = $"{minutes} 分钟内有效。如非本人操作，请忽略此邮件。";

        mail.Subject = $"MeowvOS {purpose}验证码";
        mail.Body = $"您的 MeowvOS {purpose}验证码是 {code}，{hint}";
        mail.BodyEncoding = Encoding.UTF8;
        mail.SubjectEncoding = Encoding.UTF8;
        mail.Headers.Add("Auto-Submitted", "auto-generated");

        var html = $"""
                    <div style="font:16px/1.6 system-ui,sans-serif;color:#222">
                      <h2>MeowvOS {purpose}验证码</h2>
                      <p style="font-size:28px;letter-spacing:6px">{WebUtility.HtmlEncode(code)}</p>
                      <p>{hint}</p>
                    </div>
                    """;
        mail.AlternateViews.Add(AlternateView.CreateAlternateViewFromString(html, Encoding.UTF8, MediaTypeNames.Text.Html));

        mail.To.Add(new MailAddress(email));

        using var client = new SmtpClient(options.Host, options.Port);
        client.EnableSsl = string.Equals(options.Security, "StartTls", StringComparison.OrdinalIgnoreCase);
        client.DeliveryMethod = SmtpDeliveryMethod.Network;

        if (!string.IsNullOrEmpty(options.Username))
            client.Credentials = new NetworkCredential(options.Username, options.Password ?? string.Empty);

        await client.SendMailAsync(mail, cancellationToken);
        LogSent(deleting ? "delete" : "login");
    }

    [LoggerMessage(Level = LogLevel.Information, Message = "Sent Meowv {Purpose} email.")]
    private partial void LogSent(string purpose);
}