namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherHourlyResponse(
    long Time,
    double? Temperature,
    int? WeatherCode,
    bool? IsDay,
    double? PrecipitationProbability,
    double? Precipitation,
    double? UvIndex)
{
    public double? WindSpeed { get; init; }
    public double? WindDirection { get; init; }
    public double? WindGusts { get; init; }
    public double? Humidity { get; init; }
    public double? FeelsLike { get; init; }
}
