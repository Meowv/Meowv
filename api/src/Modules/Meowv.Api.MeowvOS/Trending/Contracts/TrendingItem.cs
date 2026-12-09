namespace Meowv.Api.MeowvOS.Trending.Contracts;

internal sealed record TrendingItem(
    string Title,
    string Url,
    int? Rank = null,
    long? Heat = null,
    string? Tag = null);