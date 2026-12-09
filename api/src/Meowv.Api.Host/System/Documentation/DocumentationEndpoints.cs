namespace Meowv.Api.Host.System.Documentation;

internal static class DocumentationEndpoints
{
    internal static void MapDocumentationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/docs", Page).AllowAnonymous().WithSummary("浏览器可读的接口目录页面。");
    }

    private static IResult Page(HttpContext context)
    {
        context.Response.Headers.CacheControl = "no-store";
        return Results.Content(EndpointCatalogPage.Html, "text/html; charset=utf-8");
    }
}
