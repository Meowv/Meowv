using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Recommendations.Contracts;

internal sealed record MusicRecommendationPage(
    MusicTrack[] Items,
    string? NextCursor,
    string Strategy,
    DateTime GeneratedAt,
    bool Partial = false,
    string[]? Warnings = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    string[]? DiscoveryTrackIds = null);