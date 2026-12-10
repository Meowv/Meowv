namespace Meowv.Api.MeowvOS.Administration.Contracts;

internal sealed record MeowvOSStatsResponse(
    long Layouts,
    long LayoutItems,
    long Preferences,
    long DatabaseBytes = 0);
