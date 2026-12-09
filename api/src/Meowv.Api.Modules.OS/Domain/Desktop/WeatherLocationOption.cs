namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed record WeatherLocationOption(
    int Id,
    string Name,
    double Latitude,
    double Longitude,
    string? Admin1,
    string? Admin2,
    string? Country,
    string? CountryCode,
    string? Timezone);