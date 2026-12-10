using System.Text.Json;
using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Weather;

internal static class WeatherEndpoints
{
    internal static void MapWeatherEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/weather", Get)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("读取天气。");
        endpoints.MapGet("/os/weather/locations", Search)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("搜索天气城市。");
    }

    private static async Task<IResult> Search(
        HttpContext http,
        [FromServices] WeatherService weather,
        [FromQuery] string? q,
        [FromQuery] string lang = "en",
        CancellationToken cancellationToken = default)
    {
        http.Response.Headers.CacheControl = "no-store";
        var query = q?.Trim() ?? string.Empty;
        if (query.Length is < 2 or > 40 || query.Any(char.IsControl) || lang is not ("en" or "zh"))
            return MeowvOSResults.Error(400, "搜索关键词或语言无效。", ErrorCodes.Validation, http);

        try
        {
            var items = await weather.SearchAsync(query, lang, cancellationToken);
            return Results.Json(new WeatherLocationsResponse(items), ExternalContentJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
        {
            return MeowvOSResults.Error(502, "暂时无法搜索天气城市。", "weather_unavailable", http);
        }
    }

    private static async Task<IResult> Get(
        HttpContext http,
        [FromServices] WeatherService weather,
        [FromQuery] string? city,
        [FromQuery] string lang = "en",
        [FromQuery] string unit = "C",
        [FromQuery] double? latitude = null,
        [FromQuery] double? longitude = null,
        [FromQuery] string? name = null,
        [FromQuery] string? countryCode = null,
        CancellationToken cancellationToken = default)
    {
        http.Response.Headers.CacheControl = "no-store";
        city = city?.Trim() ?? string.Empty;
        if (city.Length > 40 || city.Any(char.IsControl) || lang is not ("en" or "zh") || unit is not ("C" or "F"))
            return MeowvOSResults.Error(400, "城市、语言或温度单位无效。", ErrorCodes.Validation, http);

        name = name?.Trim();
        countryCode = countryCode?.Trim();
        var useCoordinates = latitude.HasValue || longitude.HasValue || name is not null || countryCode is not null;
        if (useCoordinates &&
            (latitude is not { } lat || !double.IsFinite(lat) || lat is < -90 or > 90 ||
             longitude is not { } lon || !double.IsFinite(lon) || lon is < -180 or > 180 ||
             name is null || name.Length is < 1 or > 120 || name.Any(char.IsControl) ||
             (countryCode is not null && (countryCode.Length != 2 || !countryCode.All(char.IsAsciiLetter)))))
            return MeowvOSResults.Error(400, "天气位置无效。", ErrorCodes.Validation, http);

        try
        {
            var reading = useCoordinates
                ? await weather.GetCoordinatesAsync(latitude!.Value, longitude!.Value, name!, countryCode, lang, cancellationToken)
                : city.Length == 0
                    ? await weather.GetAutomaticAsync(http.Connection.RemoteIpAddress, lang, cancellationToken)
                    : await weather.GetAsync(city, lang, cancellationToken);
            return reading is null ? MeowvOSResults.Error(404, "找不到指定城市。", "weather_city_not_found", http) : Results.Json(unit == "F" ? reading.InFahrenheit() : reading, ExternalContentJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
        {
            return MeowvOSResults.Error(502, "暂时无法获取天气。", "weather_unavailable", http);
        }
    }
}