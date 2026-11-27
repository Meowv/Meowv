using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-favicon")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioFaviconController(StudioFaviconService icons) : StudioControllerBase
{
    [HttpGet("/api/studio/favicon")]
    [EndpointSummary("读取公开站点图标，支持站点图标发现。查找失败时返回 404。")]
    public async Task<IResult> Get([FromQuery] string? url, [FromQuery] int size = 64, CancellationToken cancellationToken = default)
    {
        var host = StudioFaviconService.NormalizeHost(url);
        if (host is null || size is < 16 or > 256)
            return StudioResults.Error(StatusCodes.Status400BadRequest, "图标网址或尺寸无效。", StudioErrorCodes.Validation, HttpContext);

        var icon = await icons.GetAsync(host, size, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (icon is null)
        {
            Response.Headers.CacheControl = "public, max-age=300";
            return Results.NotFound();
        }

        Response.Headers.CacheControl = icon.Size >= Math.Min(size, 32)
            ? "public, max-age=86400"
            : "public, max-age=300";
        return Results.File(icon.Bytes, icon.ContentType);
    }
}
