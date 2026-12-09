namespace Meowv.Api.Music.Devices;

internal sealed record MusicDeviceActivation(string InstallationId, string DeviceId, string DeviceCode, string Status);