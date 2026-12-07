namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioWeatherLocationsResponse(IReadOnlyList<WeatherLocationOption> Items);