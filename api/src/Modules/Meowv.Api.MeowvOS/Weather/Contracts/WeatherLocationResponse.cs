namespace Meowv.Api.MeowvOS.Weather.Contracts;

internal sealed record WeatherLocationResponse(
    string Name,
    double Latitude,
    double Longitude,
    string? CountryCode,
    string Timezone,
    int UtcOffsetSeconds,
    string Source);