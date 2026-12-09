namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicCandidateState(MusicCandidate[] Items, Dictionary<string, string> Positions, int Turn, DateTimeOffset Refreshed);