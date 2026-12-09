namespace Meowv.Api.Modules.OS.Widgets.Api.Contracts;

public sealed record OSWeatherAirQualityResponse(
    double Aqi,
    string Standard,
    double? Pm25,
    double? Pm10,
    long UpdatedAt,
    bool Stale);