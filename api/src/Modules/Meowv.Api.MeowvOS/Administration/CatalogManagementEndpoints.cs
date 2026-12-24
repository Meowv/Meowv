using Microsoft.AspNetCore.Mvc;

namespace Meowv.Api.MeowvOS.Administration;

internal static class CatalogManagementEndpoints
{
    internal static void MapCatalogManagementEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/os/setup/catalog")
            .RequireAuthorization(ApiAuthorization.ManagementPolicy)
            .RequireRateLimiting("os-catalog-management");

        group.MapGet("", ([FromServices] ICatalogSource source) => Results.Json(source.Read(refresh: true), CatalogJson.Options))
            .WithSummary("读取预设收藏夹目录和编辑版本。");

        group.MapPost("/categories", ([FromServices] CatalogStore store, SaveCategoryRequest input) =>
        {
            store.SaveCategory(input);
            return Results.NoContent();
        }).WithSummary("新增或编辑预设收藏夹分类。");

        group.MapPost("/sites", ([FromServices] CatalogStore store, SaveSiteRequest input) =>
        {
            store.SaveSite(input);
            return Results.NoContent();
        }).WithSummary("新增、编辑或移动预设网站。");

        group.MapDelete("/categories", ([FromServices] CatalogStore store, string id, string revision) =>
        {
            store.DeleteCategory(id, revision);
            return Results.NoContent();
        }).WithSummary("删除空的预设收藏夹分类。");

        group.MapDelete("/sites", ([FromServices] CatalogStore store, string id, string revision) =>
        {
            store.DeleteSite(id, revision);
            return Results.NoContent();
        }).WithSummary("删除预设网站，不影响用户已添加的项目。");
    }
}