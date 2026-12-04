namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioTrendingItem(
    string Title,
    string Url,
    int? Rank = null,
    long? Heat = null,
    string? Tag = null);