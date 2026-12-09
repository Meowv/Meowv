namespace Meowv.Api.Modules.OS.Widgets.Api.Contracts;

public sealed record OSTrendingItem(
    string Title,
    string Url,
    int? Rank = null,
    long? Heat = null,
    string? Tag = null);