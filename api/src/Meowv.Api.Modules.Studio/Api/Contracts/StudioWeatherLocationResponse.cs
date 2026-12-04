namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherLocationResponse(
    string Name,
    double Latitude,
    double Longitude,
    string? CountryCode,
    string Timezone,
    int UtcOffsetSeconds,
    string Source);