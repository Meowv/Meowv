namespace Meowv.Api.Modules.OS.Api.Contracts.Widgets;

public sealed record OSWeatherAirQualityResponse(
    double Aqi,
    string Standard,
    double? Pm25,
    double? Pm10,
    long UpdatedAt,
    bool Stale);