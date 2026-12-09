namespace Meowv.Api.Music.Devices;

internal sealed record MusicDeviceRegister(string? InstallationId, string? PublicKey, string? Model, string? OsVersion);