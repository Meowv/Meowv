namespace Meowv.Api.MeowvOS.Weather.Contracts;

internal sealed record WeatherLocationsResponse(IReadOnlyList<WeatherLocationOption> Items);