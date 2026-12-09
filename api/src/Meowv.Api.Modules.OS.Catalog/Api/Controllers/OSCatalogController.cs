using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Catalog.Api.Controllers;

[ApiController]
[AllowAnonymous]
[EnableRateLimiting("os-read")]
[EndpointModule("os", OptionsType = typeof(OSOptions))]
public sealed class OSCatalogController(OSCatalogService catalog) : OSControllerBase
{
    [HttpGet("/api/os/preset-categories")]
    [HttpGet("/api/v1/os/catalog/categories")]
    [EndpointSummary("读取收藏夹目录分类和站点数量。")]
    public IResult Categories()
    {
        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new OSPresetCategoriesResponse(catalog.ListCategories()), CatalogJson.Options);
    }

    [HttpGet("/api/os/preset-categories/{id}/sites")]
    [HttpGet("/api/v1/os/catalog/categories/{id}/sites")]
    [EndpointSummary("按原版顺序读取分类全部站点，供分批展示和整类添加。")]
    public IResult Sites(string id)
    {
        if (!Guid.TryParse(id, out var categoryId))
            return OSResults.Error(StatusCodes.Status400BadRequest, "分类 ID 无效。", OSErrorCodes.Validation, HttpContext);

        var sites = catalog.ListSites(categoryId.ToString("D"));
        if (sites is null)
            return OSResults.Error(StatusCodes.Status404NotFound, "分类不存在。", OSErrorCodes.NotFound, HttpContext);

        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new OSPresetSitesResponse(sites), CatalogJson.Options);
    }

    [HttpGet("/api/os/preset-sites/search")]
    [HttpGet("/api/v1/os/catalog/sites/search")]
    [EndpointSummary("按标题、网址或描述搜索收藏夹目录，最多返回 100 个站点。")]
    public IResult Search([FromQuery] string? q, [FromQuery] int limit = 50)
    {
        if (q?.Length > 200)
            return OSResults.Error(StatusCodes.Status400BadRequest, "搜索词不能超过 200 个字符。", OSErrorCodes.Validation, HttpContext);

        Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new OSPresetSearchResponse(catalog.Search(q ?? string.Empty, limit)), CatalogJson.Options);
    }
}