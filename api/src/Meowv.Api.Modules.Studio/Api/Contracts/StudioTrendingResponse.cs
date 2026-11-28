namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioTrendingResponse(
    StudioTrendingItem[] Items,
    long UpdatedAt,
    bool Stale,
    string? Period = null,
    string? FeedImageUrl = null);