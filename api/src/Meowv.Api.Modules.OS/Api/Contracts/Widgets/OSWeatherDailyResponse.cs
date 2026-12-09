namespace Meowv.Api.Modules.OS.Api.Contracts.Widgets;

public sealed record OSWeatherDailyResponse(
    string Date,
    int? WeatherCode,
    double? Low,
    double? High,
    double? PrecipitationProbability,
    double? Precipitation,
    long? Sunrise,
    long? Sunset,
    double? UvIndexMax)
{
    public double? WindSpeedMax { get; init; }
    public double? WindGustsMax { get; init; }
    public long? Moonrise { get; init; }
    public long? Moonset { get; init; }
    public double? MoonPhase { get; init; }
}