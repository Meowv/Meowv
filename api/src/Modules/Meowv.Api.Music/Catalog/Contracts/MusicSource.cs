namespace Meowv.Api.Music.Catalog.Contracts;

internal sealed record MusicSource(string ProviderId, string SourceTrackId, double? Confidence = null, string? Edition = null);