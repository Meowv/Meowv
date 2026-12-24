using System.Net;

namespace Meowv.Api.MeowvOS.Catalog;

internal static class CatalogRegistration
{
    public static IServiceCollection AddCatalog(this IServiceCollection services)
    {
        services.AddSingleton<ICatalogSource, CatalogSource>();
        services.AddSingleton<CatalogStore>();
        services.AddSingleton<CatalogService>();
        services.AddSingleton<FaviconService>();
        services.AddHttpClient(FaviconDownloader.ProviderClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(5);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 10
        });
        services.AddHttpClient(FaviconDownloader.DiscoveryClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(2);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            ConnectCallback = FaviconNetwork.ConnectAsync,
            MaxConnectionsPerServer = 10
        });
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, CatalogJsonContext.Default));
        return services;
    }
}