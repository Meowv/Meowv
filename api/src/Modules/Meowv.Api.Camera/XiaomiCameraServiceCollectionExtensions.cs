using System.Threading.RateLimiting;
using Meowv.Api.Camera.Streaming.Shared;
using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera;

internal static class XiaomiCameraServiceCollectionExtensions
{
    public static IServiceCollection AddXiaomiCameraModule(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton(provider => new XiaomiPlaybackLimits(provider.GetRequiredService<XiaomiCameraOptions>().MaxConcurrentStreams));
        services.AddOptions<FfmpegOptions>()
            .Bind(configuration.GetSection($"{XiaomiModuleOptions.SectionName}:FFmpeg"));
        services.AddOptions<XiaomiModuleOptions>()
            .Bind(configuration.GetSection(XiaomiModuleOptions.SectionName))
            .Validate(options => !options.Enabled || options.MaxConcurrentStreams > 0, "Modules:Camera:MaxConcurrentStreams 必须大于 0。");
        services.AddSingleton<XiaomiCameraOptions>();
        services.AddSingleton<CameraDatabase>();
        services.AddSingleton<XiaomiAccountLoginFlow>();
        services.AddSingleton<XiaomiCredentialCache>();
        services.AddSingleton<XiaomiCameraDirectoryService>();
        services.AddSingleton<CameraGrantStore>();
        services.AddSingleton<CameraAccessService>();
        services.AddSingleton<XiaomiPlaybackTicketService>();
        services.AddSingleton<XiaomiLiveStreamService>();
        services.AddSingleton<XiaomiSharedStreams>();
        services.AddSingleton<XiaomiFfmpegResolver>();
        services.AddSingleton<XiaomiHlsService>();
        services.AddSingleton<XiaomiWebRtcService>();
        services.AddSingleton<XiaomiModuleRuntime>();
        if (!XiaomiModuleOptions.IsDisabled(configuration))
        {
            services.AddSingleton<IUserSessionObserver>(provider => new CameraSessionObserver(() =>
                provider.GetRequiredService<XiaomiModuleRuntime>().IsReady
                    ? provider.GetRequiredService<XiaomiPlaybackTicketService>()
                    : null,
                () => provider.GetRequiredService<XiaomiModuleRuntime>().IsReady
                    ? provider.GetRequiredService<XiaomiWebRtcService>()
                    : null));
            services.AddHostedService(provider => provider.GetRequiredService<XiaomiModuleRuntime>());
        }

        services.AddHttpClient("xiaomi-cloud", client => client.Timeout = TimeSpan.FromSeconds(20)).RemoveAllLoggers();
        services.ConfigureHttpJsonOptions(options => options.SerializerOptions.TypeInfoResolverChain.Add(XiaomiHttpJsonContext.Default));
        services.AddRateLimiter(options =>
        {
            options.AddPolicy("xiaomi-bootstrap", context => CreateLimiter(context, 10));
            options.AddPolicy("xiaomi-devices", context => CreateLimiter(context, 30));
            options.AddPolicy("xiaomi-playback-session", context => CreateLimiter(context, 20));
            options.AddPolicy("xiaomi-motor", context => CreateLimiter(context, 20));
            options.AddPolicy("camera-access", context => CreateLimiter(context, 60));
        });
        return services;
    }

    private static RateLimitPartition<string> CreateLimiter(HttpContext context, int permitLimit)
    {
        return RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permitLimit,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
            AutoReplenishment = true
        });
    }
}