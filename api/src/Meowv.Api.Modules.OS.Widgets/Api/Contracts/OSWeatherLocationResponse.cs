namespace Meowv.Api.Modules.OS.Widgets.Api.Contracts;

public sealed record OSWeatherLocationResponse(
    string Name,
    double Latitude,
    double Longitude,
    string? CountryCode,
    string Timezone,
    int UtcOffsetSeconds,
    string Source);