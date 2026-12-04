namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherResponse(
    string City,
    double Temperature,
    string Unit,
    string Condition,
    string Icon,
    double? Humidity,
    double? WindSpeed,
    double? FeelsLike,
    double? Low,
    double? High,
    long UpdatedAt,
    bool Stale)
{
    public int SchemaVersion => 2;
    public int? WeatherCode { get; init; }
    public bool? IsDay { get; init; }
    public string WindSpeedUnit => "m/s";
    public double? WindDirection { get; init; }
    public double? Precipitation { get; init; }
    public long FetchedAt { get; init; }
    public StudioWeatherLocationResponse? Location { get; init; }
    public IReadOnlyList<StudioWeatherHourlyResponse> Hourly { get; init; } = [];
    public IReadOnlyList<StudioWeatherDailyResponse> Daily { get; init; } = [];
    public StudioWeatherAirQualityResponse? AirQuality { get; init; }

    public StudioWeatherResponse InFahrenheit()
    {
        return this with
        {
            Unit = "F",
            Temperature = Temperature * 9 / 5 + 32,
            FeelsLike = Convert(FeelsLike),
            Low = Convert(Low),
            High = Convert(High),
            Hourly = Hourly.Select(hour => hour with { Temperature = Convert(hour.Temperature) }).ToArray(),
            Daily = Daily.Select(day => day with { Low = Convert(day.Low), High = Convert(day.High) }).ToArray()
        };

        static double? Convert(double? celsius)
        {
            return celsius * 9 / 5 + 32;
        }
    }
}