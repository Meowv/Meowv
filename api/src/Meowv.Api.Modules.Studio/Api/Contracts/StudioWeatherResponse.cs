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
    public StudioWeatherResponse InFahrenheit()
    {
        return this with
        {
            Unit = "F",
            Temperature = Temperature * 9 / 5 + 32,
            FeelsLike = Convert(FeelsLike),
            Low = Convert(Low),
            High = Convert(High)
        };

        static double? Convert(double? celsius)
        {
            return celsius * 9 / 5 + 32;
        }
    }
}