using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-read")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioWeatherController(StudioWeatherService weather) : StudioControllerBase
{
    [HttpGet("/api/studio/weather")]
    [EndpointSummary("读取天气；空城市时尝试本地 IP 定位，回退武汉。")]
    public async Task<IResult> Get([FromQuery] string? city, [FromQuery] string lang = "en", [FromQuery] string unit = "C", CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        city = city?.Trim() ?? string.Empty;
        if (city.Length > 40 || city.Any(char.IsControl) || lang is not ("en" or "zh") || unit is not ("C" or "F"))
            return StudioResults.Error(400, "城市、语言或温度单位无效。", StudioErrorCodes.Validation, HttpContext);

        try
        {
            var reading = city.Length == 0
                ? await weather.GetAutomaticAsync(HttpContext.Connection.RemoteIpAddress, lang, cancellationToken)
                : await weather.GetAsync(city, lang, cancellationToken);
            return reading is null ? StudioResults.Error(404, "找不到指定城市。", "weather_city_not_found", HttpContext) : Results.Json(unit == "F" ? reading.InFahrenheit() : reading, StudioJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested && exception is HttpRequestException or IOException or JsonException or OperationCanceledException)
        {
            return StudioResults.Error(502, "暂时无法获取天气。", "weather_unavailable", HttpContext);
        }
    }
}
