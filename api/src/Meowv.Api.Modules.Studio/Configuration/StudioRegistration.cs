using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.Studio.Configuration;

public static class StudioRegistration
{
    public static IServiceCollection AddStudioModule(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new StudioOptions();
        configuration.GetSection(StudioOptions.SectionName).Bind(options);

        var jwt = new StudioJwtOptions();
        configuration.GetSection($"{StudioOptions.SectionName}:Jwt").Bind(jwt);

        var smtp = new StudioSmtpOptions();
        configuration.GetSection($"{StudioOptions.SectionName}:Smtp").Bind(smtp);

        if (smtp.IsConfigured && !string.Equals(smtp.Security, "StartTls", StringComparison.OrdinalIgnoreCase) && !string.Equals(smtp.Security, "None", StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("Modules:Studio:Smtp:Security 仅支持 StartTls 或 None。");

        services.AddSingleton(options);
        var oauth = new StudioOAuthOptions();
        configuration.GetSection($"{StudioOptions.SectionName}:OAuth").Bind(oauth);
        services.AddSingleton(oauth);
        services.AddSingleton<IStudioOAuthProvider, StudioGitHubOAuthProvider>();
        services.AddSingleton<IStudioOAuthProvider, StudioGoogleOAuthProvider>();
        services.AddSingleton<StudioOAuthAttempts>();
        services.AddScoped<StudioOAuthService>();
        services.AddHttpClient(StudioOAuthHttp.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(8);
            client.MaxResponseContentBufferSize = 256 * 1024;
            client.DefaultRequestHeaders.Accept.ParseAdd("application/json");
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvStudio/1.0");
        }).RemoveAllLoggers().ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false });
        services.AddSingleton(jwt);
        services.AddSingleton(smtp);

        services.AddSingleton<IStudioClock, StudioSystemClock>();
        services.AddSingleton<StudioDatabase>();
        services.AddSingleton<IStudioStore, StudioAccountStore>();
        services.AddSingleton<IStudioBackgroundStore, StudioBackgroundStore>();
        services.AddSingleton<IStudioIdentityStore, StudioIdentityStore>();
        services.AddSingleton<IStudioPasswordHasher, StudioPasswordHasher>();
        services.AddSingleton<IStudioOneTimeTokenService, StudioOneTimeTokenService>();
        services.AddSingleton<IStudioAttemptLimiter, StudioAttemptLimiter>();
        services.AddSingleton<IStudioUserAssetStore, StudioUserAssetStore>();
        services.AddSingleton<IStudioEmailSender, StudioSmtpEmailSender>();
        services.AddSingleton<StudioJwtKeyProvider>();
        services.AddSingleton<StudioTokenService>();
        services.AddSingleton<IStudioTokenService>(provider => provider.GetRequiredService<StudioTokenService>());
        services.AddSingleton<IStudioLayoutCodec, StudioLayoutCodec>();
        services.AddSingleton<IStudioCatalogSource, StudioCatalogSource>();
        services.AddSingleton<StudioCatalogService>();
        services.AddSingleton<StudioWeatherService>();
        services.AddSingleton<StudioWeatherLocation>();
        services.AddSingleton<StudioTrendingService>();
        services.AddHttpClient(StudioTrendingService.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(5);
            client.MaxResponseContentBufferSize = 2 * 1024 * 1024;
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvStudio/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            MaxConnectionsPerServer = 8
        });
        services.AddHttpClient(StudioWeatherService.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(4);
            client.MaxResponseContentBufferSize = 256 * 1024;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 8
        });
        services.AddSingleton<StudioFaviconService>();
        services.AddHttpClient(StudioFaviconService.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(4);
            client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvStudio/1.0");
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            MaxConnectionsPerServer = 10
        });
        services.AddHttpClient(StudioFaviconService.DiscoveryClientName, client => { client.DefaultRequestHeaders.UserAgent.ParseAdd("MeowvStudio/1.0"); }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false,
            UseProxy = false,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli,
            ConnectCallback = StudioFaviconNetwork.ConnectAsync,
            MaxConnectionsPerServer = 10
        });

        services.AddScoped<StudioAuthService>();
        services.AddScoped<StudioUserService>();
        services.AddScoped<StudioBackgroundService>();
        services.AddScoped<StudioLayoutService>();
        services.AddScoped<StudioAdminService>();

        services.AddSingleton<IEndpointModule, StudioModule>();
        services.AddHostedService<StudioInitializationService>();
        services.AddHostedService<StudioEmailDispatcher>();

        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, StudioJsonContext.Default));

        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, StudioAuthenticationHandler>(StudioPolicies.SchemeName, _ => { });

        services.AddAuthorization(auth =>
        {
            auth.AddPolicy(StudioPolicies.User, policy => policy
                .AddAuthenticationSchemes(StudioPolicies.SchemeName)
                .RequireAuthenticatedUser());

            auth.AddPolicy(StudioPolicies.Verified, policy => policy
                .AddAuthenticationSchemes(StudioPolicies.SchemeName)
                .RequireAuthenticatedUser()
                .RequireClaim(StudioPolicies.EmailVerifiedClaim, "true"));

            auth.AddPolicy(StudioPolicies.Admin, policy => policy
                .AddAuthenticationSchemes(StudioPolicies.SchemeName)
                .RequireAuthenticatedUser()
                .RequireClaim(StudioPolicies.RoleClaim, "admin"));
        });

        services.AddSingleton<IAuthorizationMiddlewareResultHandler, StudioAuthorizationResultHandler>();

        services.AddRateLimiter(limits =>
        {
            limits.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limits.OnRejected = async (context, cancellationToken) =>
            {
                var http = context.HttpContext;
                http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    http.Response.Headers.RetryAfter = Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);

                if (!http.Request.Path.StartsWithSegments("/api/studio")) return;

                var requestId = StudioRequestIdMiddleware.ResolveOrCreate(http.Request);
                http.Items[StudioRequestIdMiddleware.ItemKey] = requestId;
                http.Response.Headers[StudioRequestIdMiddleware.HeaderName] = requestId;
                http.Response.Headers.CacheControl = "no-store";
                await http.Response.WriteAsJsonAsync(
                    new StudioApiError("请求过于频繁，请稍后重试。", StudioErrorCodes.Throttled, requestId),
                    StudioJson.Options,
                    cancellationToken);
            };

            AddIpPolicy(limits, "studio-auth", 20, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "studio-read", 120, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "studio-favicon", 240, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "studio-write", 60, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "studio-admin", 30, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "studio-setup", 6, TimeSpan.FromMinutes(1));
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
