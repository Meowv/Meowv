namespace Meowv.Api.Modules.OS.Api.Contracts.Widgets;

public sealed record OSTrendingItem(
    string Title,
    string Url,
    int? Rank = null,
    long? Heat = null,
    string? Tag = null);