namespace Meowv.Api.MeowvOS.Trending.Contracts;

internal sealed record TrendingResponse(
    TrendingItem[] Items,
    long UpdatedAt,
    bool Stale);