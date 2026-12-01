using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Music.Domain;

internal sealed record QQSessionStatus(
    string Status,
    QQLoginAttempt? Attempt,
    string[] Devices,
    bool CanLogin,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string? ConfigurationIssue = null);