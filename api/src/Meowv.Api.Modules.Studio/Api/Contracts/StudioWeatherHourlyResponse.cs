namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherHourlyResponse(
    long Time,
    double? Temperature,
    int? WeatherCode,
    bool? IsDay,
    double? PrecipitationProbability,
    double? Precipitation,
    double? UvIndex);