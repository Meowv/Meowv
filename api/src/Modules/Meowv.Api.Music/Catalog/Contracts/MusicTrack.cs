namespace Meowv.Api.Music.Catalog.Contracts;

internal sealed record MusicTrack(string Id, string Title, string[] Artists, string? Album, long? DurationMs, string? CoverUrl, string? Isrc, string Availability, MusicSource[] Sources);