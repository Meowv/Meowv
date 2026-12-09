using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Configuration;

public static class OSRegistration
{
    public static IServiceCollection AddOSModule(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new OSOptions();
        configuration.GetSection(OSOptions.SectionName).Bind(options);
        var smtp = new OSSmtpOptions();
        configuration.GetSection($"{OSOptions.SectionName}:Smtp").Bind(smtp);

        if (smtp.IsConfigured && !string.Equals(smtp.Security, "StartTls", StringComparison.OrdinalIgnoreCase) && !string.Equals(smtp.Security, "None", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Modules:MeowvOS:Smtp:Security 仅支持 StartTls 或 None。");

        services.AddSingleton(options);
        services.AddSingleton(smtp);

        services.AddSingleton<IOSClock, OSSystemClock>();
        services.AddSingleton<OSDatabase>();
        services.AddSingleton<IOSStore, OSAccountStore>();
        services.AddSingleton<IOSUserAssetStore, OSUserAssetStore>();
        services.AddSingleton<IOSEmailSender, OSSmtpEmailSender>();
        services.AddSingleton<IOSLayoutCodec, OSLayoutCodec>();
        services.AddSingleton<IOSCatalogSource, OSCatalogSource>();
        services.AddSingleton<OSCatalogService>();
        services.AddSingleton<OSWeatherService>();
        services.AddSingleton<OSWeatherLocation>();
        services.AddSingleton<OSTrendingService>();
        services.AddSingleton<OSBingDailyService>();
        services.AddHttpClient(OSBingDailyService.ClientName, client =>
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
        services.AddHttpClient(OSTrendingService.ClientName, client =>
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
        services.AddHttpClient(OSWeatherService.ClientName, client =>
        {
            // Search, forecast, and air-quality requests already have operation deadlines.
            client.Timeout = Timeout.InfiniteTimeSpan;
            client.MaxResponseContentBufferSize = 256 * 1024;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 8
        });
        services.AddSingleton<OSFaviconService>();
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

        services.AddScoped<OSAuthService>();
        services.AddScoped<OSUserService>();
        services.AddScoped<OSLayoutService>();

        services.AddSingleton<IEndpointModule, OSModule>();
        services.AddHostedService<OSInitializationService>();

        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, OSJsonContext.Default));

        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, OSAuthenticationHandler>(OSPolicies.SchemeName, _ => { });

        services.AddAuthorization(auth =>
            auth.AddPolicy(OSPolicies.User, policy => policy
                .AddAuthenticationSchemes(OSPolicies.SchemeName)
                .RequireAuthenticatedUser()));

        services.AddSingleton<OSCodeSecrets>();
        services.AddHttpClient(OSAvatarProvider.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(2);
            client.MaxResponseContentBufferSize = OSDesktopLimits.MaxAvatarBytes;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false, UseCookies = false
        });
        services.AddSingleton<OSAvatarProvider>();
        services.AddSingleton<OSAvatarEncoder>();

        services.AddSingleton<IAuthorizationMiddlewareResultHandler, OSAuthorizationResultHandler>();

        services.AddRateLimiter(limits =>
        {
            limits.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limits.OnRejected = async (context, cancellationToken) =>
            {
                var http = context.HttpContext;
                http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    http.Response.Headers.RetryAfter = Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);

                if (!http.Request.Path.StartsWithSegments("/api/os")) return;

                var requestId = OSRequestIdMiddleware.ResolveOrCreate(http.Request);
                http.Items[OSRequestIdMiddleware.ItemKey] = requestId;
                http.Response.Headers[OSRequestIdMiddleware.HeaderName] = requestId;
                http.Response.Headers.CacheControl = "no-store";
                await http.Response.WriteAsJsonAsync(
                    new OSApiError("请求过于频繁，请稍后重试。", OSErrorCodes.Throttled, requestId),
                    OSJson.Options,
                    cancellationToken);
            };

            AddIpPolicy(limits, "os-auth", 20, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "os-email", 5, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "os-read", 120, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "os-favicon", 240, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "os-write", 60, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "os-setup", 6, TimeSpan.FromMinutes(1));
        });

        return services;
    }

    private static void AddIpPolicy(RateLimiterOptions limits, string name, int permitLimit, TimeSpan window)
    {
        limits.AddPolicy(name, context => RateLimitPartition.GetFixedWindowLimiter(
            context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = window,
                QueueLimit = 0,
                AutoReplenishment = true
            }));
    }
}