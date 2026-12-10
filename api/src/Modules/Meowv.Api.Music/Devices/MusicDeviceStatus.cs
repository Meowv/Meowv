using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Devices;

internal sealed record MusicDeviceStatus(
    string InstallationId,
    string DeviceCode,
    string Status,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string? EncryptedToken = null);