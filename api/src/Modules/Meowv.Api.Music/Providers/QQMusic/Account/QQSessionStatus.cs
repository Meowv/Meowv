using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Providers.QQMusic.Account;

internal sealed record QQSessionStatus(
    string Status,
    QQLoginAttempt? Attempt,
    string[] Devices,
    bool CanLogin,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string? ConfigurationIssue = null);