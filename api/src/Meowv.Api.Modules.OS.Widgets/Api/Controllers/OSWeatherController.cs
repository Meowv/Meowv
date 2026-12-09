using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Widgets.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("os-read")]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSWeatherController(OSWeatherService weather) : OSControllerBase
{
    [HttpGet("/api/os/weather/locations")]
    [HttpGet("/api/v1/os/widgets/weather/locations")]
    [EndpointSummary("搜索天气城市。")]
    public async Task<IResult> Search([FromQuery] string? q, [FromQuery] string lang = "en", CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        var query = q?.Trim() ?? string.Empty;
        if (query.Length is < 2 or > 40 || query.Any(char.IsControl) || lang is not ("en" or "zh"))
            return OSResults.Error(400, "搜索关键词或语言无效。", OSErrorCodes.Validation, HttpContext);

        try
        {
            var items = await weather.SearchAsync(query, lang, cancellationToken);
            return Results.Json(new OSWeatherLocationsResponse(items), WidgetsJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
        {
            return OSResults.Error(502, "暂时无法搜索天气城市。", "weather_unavailable", HttpContext);
        }
    }

    [HttpGet("/api/os/weather")]
    [HttpGet("/api/v1/os/widgets/weather")]
    [EndpointSummary("读取天气；空城市时尝试本地 IP 定位，回退武汉。")]
    public async Task<IResult> Get([FromQuery] string? city, [FromQuery] string lang = "en",
        [FromQuery] string unit = "C", [FromQuery] double? latitude = null, [FromQuery] double? longitude = null,
        [FromQuery] string? name = null, [FromQuery] string? countryCode = null, CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        city = city?.Trim() ?? string.Empty;
        if (city.Length > 40 || city.Any(char.IsControl) || lang is not ("en" or "zh") || unit is not ("C" or "F"))
            return OSResults.Error(400, "城市、语言或温度单位无效。", OSErrorCodes.Validation, HttpContext);

        name = name?.Trim();
        countryCode = countryCode?.Trim();
        var useCoordinates = latitude.HasValue || longitude.HasValue || name is not null || countryCode is not null;
        if (useCoordinates &&
            (latitude is not { } lat || !double.IsFinite(lat) || lat is < -90 or > 90 ||
             longitude is not { } lon || !double.IsFinite(lon) || lon is < -180 or > 180 ||
             name is null || name.Length is < 1 or > 120 || name.Any(char.IsControl) ||
             (countryCode is not null && (countryCode.Length != 2 || !countryCode.All(char.IsAsciiLetter)))))
            return OSResults.Error(400, "天气位置无效。", OSErrorCodes.Validation, HttpContext);

        try
        {
            var reading = useCoordinates
                ? await weather.GetCoordinatesAsync(latitude!.Value, longitude!.Value, name!, countryCode, lang, cancellationToken)
                : city.Length == 0
                    ? await weather.GetAutomaticAsync(HttpContext.Connection.RemoteIpAddress, lang, cancellationToken)
                    : await weather.GetAsync(city, lang, cancellationToken);
            return reading is null ? OSResults.Error(404, "找不到指定城市。", "weather_city_not_found", HttpContext) : Results.Json(unit == "F" ? reading.InFahrenheit() : reading, WidgetsJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
        {
            return OSResults.Error(502, "暂时无法获取天气。", "weather_unavailable", HttpContext);
        }
    }
}