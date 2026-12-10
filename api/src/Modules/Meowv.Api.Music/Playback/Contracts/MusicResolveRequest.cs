namespace Meowv.Api.Music.Playback.Contracts;

internal sealed record MusicResolveRequest(string? TrackId, string? PreferredProviderId = null, string Quality = "auto", string? ExcludedProviderId = null);