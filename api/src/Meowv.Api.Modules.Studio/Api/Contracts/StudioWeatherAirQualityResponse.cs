namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherAirQualityResponse(
    double Aqi,
    string Standard,
    double? Pm25,
    double? Pm10,
    long UpdatedAt,
    bool Stale);