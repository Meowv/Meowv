using System.Net;

namespace Meowv.Api.Modules.OS.Catalog.Configuration;

public static class CatalogRegistration
{
    public static IServiceCollection AddOSCatalogModule(this IServiceCollection services)
    {
        services.AddSingleton<IOSCatalogSource, OSCatalogSource>();
        services.AddSingleton<OSCatalogService>();
        services.AddHttpClient(OSFaviconService.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(4);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 10
        });
        services.AddHttpClient(OSFaviconService.DiscoveryClientName, client => { client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0"); }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            ConnectCallback = OSFaviconNetwork.ConnectAsync,
            MaxConnectionsPerServer = 10
        });
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, CatalogJsonContext.Default));
        return services;
    }
}
