namespace Meowv.Api.Music.Devices;

internal sealed record MusicDevice(
    string InstallationId,
    string DeviceId,
    string DeviceCode,
    string Model,
    string OsVersion,
    string Status,
    DateTime CreatedAt,
    DateTime? ActivatedAt,
    DateTime? LastSeen,
    DateTime? RevokedAt,
    string KeyFingerprint);