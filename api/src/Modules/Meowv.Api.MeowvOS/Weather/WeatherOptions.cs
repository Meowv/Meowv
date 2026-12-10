namespace Meowv.Api.MeowvOS.Weather;

internal sealed class WeatherOptions
{
    public int RequestTimeoutSeconds { get; set; } = 8;
    public int AirQualityTimeoutSeconds { get; set; } = 3;
}