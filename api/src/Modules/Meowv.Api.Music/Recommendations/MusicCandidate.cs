namespace Meowv.Api.Music.Recommendations;

internal sealed record MusicCandidate(MusicCandidateSource[] Sources, DateTimeOffset Added, DateTimeOffset Seen, bool Discovery, bool Private = false);