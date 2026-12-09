namespace Meowv.Api.Music.Playback.Contracts;

internal sealed record MusicResolvedTrack(string TrackId, string ProviderId, string SourceTrackId, double Confidence, MusicAudio Audio);