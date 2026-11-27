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
    string? Tag = null);
