using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Catalog;

internal static class CatalogEndpoints
{
    internal static void MapCatalogEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/os/catalog/categories", Categories)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("读取收藏夹目录分类和站点数量。");

        endpoints.MapGet("/os/catalog/categories/{id}/sites", Sites)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("按原版顺序读取分类全部站点，供分批展示和整类添加。");

        endpoints.MapGet("/os/catalog/sites/search", Search)
            .AllowAnonymous()
            .RequireRateLimiting("os-read")
            .WithSummary("按标题、网址或描述搜索收藏夹目录，最多返回 100 个站点。");
    }

    private static IResult Categories(HttpContext http, [FromServices] CatalogService catalog)
    {
        http.Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new PresetCategoriesResponse(catalog.ListCategories()), CatalogJson.Options);
    }

    private static IResult Sites(HttpContext http, [FromServices] CatalogService catalog, string id)
    {
        if (!Guid.TryParse(id, out var categoryId))
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "分类 ID 无效。", ErrorCodes.Validation, http);

        var sites = catalog.ListSites(categoryId.ToString("D"));
        if (sites is null)
            return MeowvOSResults.Error(StatusCodes.Status404NotFound, "分类不存在。", ErrorCodes.NotFound, http);

        http.Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new PresetSitesResponse(sites), CatalogJson.Options);
    }

    private static IResult Search(
        HttpContext http,
        [FromServices] CatalogService catalog,
        [FromQuery] string? q,
        [FromQuery] int limit = 50)
    {
        if (q?.Length > 200)
            return MeowvOSResults.Error(StatusCodes.Status400BadRequest, "搜索词不能超过 200 个字符。", ErrorCodes.Validation, http);

        http.Response.Headers.CacheControl = "public, max-age=0, must-revalidate";
        return Results.Json(new PresetSearchResponse(catalog.Search(q ?? string.Empty, limit)), CatalogJson.Options);
    }
}