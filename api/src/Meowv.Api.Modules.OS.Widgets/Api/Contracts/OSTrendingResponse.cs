namespace Meowv.Api.Modules.OS.Widgets.Api.Contracts;

public sealed record OSTrendingResponse(
    OSTrendingItem[] Items,
    long UpdatedAt,
    bool Stale);