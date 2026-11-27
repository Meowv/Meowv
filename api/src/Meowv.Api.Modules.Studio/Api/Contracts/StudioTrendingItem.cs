namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioTrendingItem(
    string Title,
    string Url,
    string? Description = null,
    string? Language = null,
    long? Stars = null,
    long? GainedStars = null,
    int? Rank = null,
    long? Heat = null,
    string? Tag = null,
    string? Score = null,
    string? Creator = null,
    long? Views = null,
    long? Danmaku = null,
    long? DurationSeconds = null,
    string? CoverUrl = null);
