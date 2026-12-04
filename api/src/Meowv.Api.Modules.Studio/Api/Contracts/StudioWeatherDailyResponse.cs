namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherDailyResponse(
    string Date,
    int? WeatherCode,
    double? Low,
    double? High,
    double? PrecipitationProbability,
    double? Precipitation,
    long? Sunrise,
    long? Sunset,
    double? UvIndexMax);