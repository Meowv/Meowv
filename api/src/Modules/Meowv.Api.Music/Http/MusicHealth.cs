namespace Meowv.Api.Music.Http;

internal sealed record MusicHealth(string Status, int EnabledProviderCount, string ConfigVersion);