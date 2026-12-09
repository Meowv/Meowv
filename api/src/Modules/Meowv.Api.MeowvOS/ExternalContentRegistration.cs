using System.Net;

namespace Meowv.Api.MeowvOS;

internal static class ExternalContentRegistration
{
    public static IServiceCollection AddExternalContent(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<WeatherService>();
        services.AddSingleton<OpenMeteoProvider>();
        services.AddOptions<WeatherOptions>().Bind(configuration.GetSection($"{MeowvOSOptions.SectionName}:Weather"))
            .Validate(options => options.RequestTimeoutSeconds is >= 1 and <= 60 &&
                                 options.AirQualityTimeoutSeconds is >= 1 and <= 60, "天气请求超时须为 1 到 60 秒。");
        services.AddSingleton<WeatherLocation>();
        services.AddSingleton<TrendingService>();
        services.AddSingleton<WeiboProvider>();
        services.AddSingleton<BingDailyService>();
        services.AddSingleton<BingDailyProvider>();
        services.AddHttpClient(BingDailyProvider.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 256 * 1024;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            MaxConnectionsPerServer = 4
        });
        services.AddHttpClient(WeiboProvider.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 2 * 1024 * 1024;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvOS/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            MaxConnectionsPerServer = 8
        });
        services.AddHttpClient(OpenMeteoProvider.ClientName, client =>
        {
            client.Timeout = Timeout.InfiniteTimeSpan;
            client.MaxResponseContentBufferSize = 256 * 1024;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 8
        });
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, ExternalContentJsonContext.Default));
        return services;
    }
}