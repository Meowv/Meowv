using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("studio-read")]
[EndpointModule("studio", OptionsType = typeof(StudioOptions))]
public sealed class StudioCatalogController(StudioCatalogService catalog) : StudioControllerBase
{
    [HttpGet("/api/studio/preset-categories")]
    [EndpointSummary("读取收藏夹目录分类和站点数量。")]
    public IResult Categories()
    {
        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new StudioPresetCategoriesResponse(catalog.ListCategories()), StudioJson.Options);
    }

    [HttpGet("/api/studio/preset-categories/{id}/sites")]
    [EndpointSummary("按原版顺序读取分类全部站点，供分批展示和整类添加。")]
    public IResult Sites(string id)
    {
        if (!Guid.TryParse(id, out var categoryId))
            return StudioResults.Error(StatusCodes.Status400BadRequest, "分类 ID 无效。", StudioErrorCodes.Validation, HttpContext);

        var sites = catalog.ListSites(categoryId.ToString("D"));
        if (sites is null)
            return StudioResults.Error(StatusCodes.Status404NotFound, "分类不存在。", StudioErrorCodes.NotFound, HttpContext);

        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new StudioPresetSitesResponse(sites), StudioJson.Options);
    }

    [HttpGet("/api/studio/preset-sites/search")]
    [EndpointSummary("按标题、网址或描述搜索收藏夹目录，最多返回 100 个站点。")]
    public IResult Search([FromQuery] string? q, [FromQuery] int limit = 50)
    {
        if (q?.Length > 200)
            return StudioResults.Error(StatusCodes.Status400BadRequest, "搜索词不能超过 200 个字符。", StudioErrorCodes.Validation, HttpContext);

        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new StudioPresetSearchResponse(catalog.Search(q ?? string.Empty, limit)), StudioJson.Options);
    }
}