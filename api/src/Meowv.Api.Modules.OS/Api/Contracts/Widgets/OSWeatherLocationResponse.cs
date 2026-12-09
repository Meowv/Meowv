namespace Meowv.Api.Modules.OS.Api.Contracts.Widgets;

public sealed record OSWeatherLocationResponse(
    string Name,
    double Latitude,
    double Longitude,
    string? CountryCode,
    string Timezone,
    int UtcOffsetSeconds,
    string Source);