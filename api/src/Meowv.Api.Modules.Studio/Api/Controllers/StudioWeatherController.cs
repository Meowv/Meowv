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
    [EndpointSummary("按城市、语言和温度单位读取天气，空城市使用武汉。")]
    public async Task<IResult> Get([FromQuery] string? city, [FromQuery] string lang = "en",
        [FromQuery] string unit = "C", CancellationToken cancellationToken = default)
    {
        Response.Headers.CacheControl = "no-store";
        city = city?.Trim() ?? string.Empty;
        if (city.Length > 40 || city.Any(char.IsControl) || lang is not ("en" or "zh") || unit is not ("C" or "F"))
            return StudioResults.Error(400, "城市、语言或温度单位无效。", StudioErrorCodes.Validation, HttpContext);

        try
        {
            var reading = await weather.GetAsync(city, lang, cancellationToken);
            if (reading is null)
                return StudioResults.Error(404, "找不到指定城市。", "weather_city_not_found", HttpContext);

            return Results.Json(unit == "F" ? reading.InFahrenheit() : reading, StudioJson.Options);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested &&
            exception is (HttpRequestException or IOException or JsonException or OperationCanceledException))
        {
            return StudioResults.Error(502, "暂时无法获取天气。", "weather_unavailable", HttpContext);
        }
    }
}
