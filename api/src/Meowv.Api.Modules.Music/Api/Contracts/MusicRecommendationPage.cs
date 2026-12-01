using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Music.Api.Contracts;

public sealed record MusicRecommendationPage(
    MusicTrack[] Items,
    string? NextCursor,
    string Strategy,
    DateTime GeneratedAt,
    bool Partial = false,
    string[]? Warnings = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string[]? DiscoveryTrackIds = null);