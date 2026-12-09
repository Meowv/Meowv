namespace Meowv.Api.Modules.OS.Api.Contracts.Widgets;

public sealed record OSTrendingResponse(
    OSTrendingItem[] Items,
    long UpdatedAt,
    bool Stale);