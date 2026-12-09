using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Catalog.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("os-favicon")]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSFaviconController(OSFaviconService icons) : OSControllerBase
{
    [HttpGet("/api/os/favicon")]
    [HttpGet("/api/v1/os/catalog/favicons")]
    [EndpointSummary("读取公开站点图标，支持站点图标发现。查找失败时返回 404。")]
    public async Task<IResult> Get([FromQuery] string? url, [FromQuery] int size = 64, CancellationToken cancellationToken = default)
    {
        var host = OSFaviconService.NormalizeHost(url);
        if (host is null || size is < 16 or > 256)
            return OSResults.Error(StatusCodes.Status400BadRequest, "图标网址或尺寸无效。", OSErrorCodes.Validation, HttpContext);

        var icon = await icons.GetAsync(host, size, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (icon is null)
        {
            Response.Headers.CacheControl = "public, max-age=300";
            return Results.NotFound();
        }

        Response.Headers.CacheControl = icon.Size >= Math.Min(size, 32) ? "public, max-age=86400" : "public, max-age=300";
        return Results.File(icon.Bytes, icon.ContentType);
    }
}