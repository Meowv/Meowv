namespace Meowv.Api.MeowvOS.Weather.Contracts;

internal sealed record WeatherAirQualityResponse(
    double Aqi,
    string Standard,
    double? Pm25,
    double? Pm10,
    long UpdatedAt,
    bool Stale);