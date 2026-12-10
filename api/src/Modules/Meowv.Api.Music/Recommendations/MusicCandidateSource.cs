namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicCandidateSource(MusicTrack Track, string? MediaId = null, long MediaSize = 0, bool? RequiresMembership = null);