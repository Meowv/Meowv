using System.Globalization;
using System.Threading.RateLimiting;
using Meowv.Api.Modules.OS.Catalog.Configuration;
using Meowv.Api.Modules.OS.Identity.Configuration;
using Meowv.Api.Modules.OS.Shared.Api.JsonContexts;
using Meowv.Api.Modules.OS.Shared.Configuration;
using Meowv.Api.Modules.OS.Shared.Domain;
using Meowv.Api.Modules.OS.Shared.Infrastructure;
using Meowv.Api.Modules.OS.Widgets.Configuration;
using Meowv.Api.Modules.OS.Workspace.Configuration;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Modules.OS.Configuration;

public static class OSRegistration
{
    public static IServiceCollection AddOSModule(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new OSOptions();
        configuration.GetSection(OSOptions.SectionName).Bind(options);
        services.AddSingleton(options);

        services.AddSingleton<IOSClock, OSSystemClock>();
        services.AddSingleton<OSDatabase>();
        services.AddSingleton<IEndpointModule, OSModule>();
        services.AddHostedService<OSInitializationService>();

        services.AddOSIdentityModule(configuration);
        services.AddOSWorkspaceModule();
        services.AddOSCatalogModule();
        services.AddOSWidgetsModule();

        services.AddRateLimiter(limits =>
        {
            limits.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            limits.OnRejected = async (context, cancellationToken) =>
            {
                var http = context.HttpContext;
                http.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    http.Response.Headers.RetryAfter = Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);

                if (!http.Request.Path.StartsWithSegments("/api/os") && !http.Request.Path.StartsWithSegments("/api/v1/os")) return;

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
