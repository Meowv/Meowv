using System.Threading.RateLimiting;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.MeowvOS;

internal static class MeowvOSRegistration
{
    public static IServiceCollection AddMeowvOSServices(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new MeowvOSOptions();
        try
        {
            var section = configuration.GetSection(MeowvOSOptions.SectionName);
            section.GetSection("Identity").Bind(options);
            options.Enabled = section.GetValue(nameof(MeowvOSOptions.Enabled), options.Enabled);
        }
        catch (InvalidOperationException)
        {
            options.BindingFailed = true;
        }

        services.AddSingleton(options);

        services.AddSingleton<MeowvOSDatabase>();
        services.AddSingleton<StatisticsStore>();
        services.AddSingleton<MeowvOSInitialization>();
        if (options is { Enabled: true, BindingFailed: false })
            services.AddHostedService(provider => provider.GetRequiredService<MeowvOSInitialization>());

        services.AddIdentity(configuration);
        services.AddWorkspace();
        services.AddCatalog();
        services.AddExternalContent(configuration);

        services.AddRateLimiter(limits =>
        {
            limits.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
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