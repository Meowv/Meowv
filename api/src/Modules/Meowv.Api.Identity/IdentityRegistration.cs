using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;

namespace Meowv.Api.Identity;

internal static class IdentityRegistration
{
    public static IServiceCollection AddIdentityServices(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new IdentityOptions();
        try
        {
            configuration.GetSection(IdentityOptions.SectionName).Bind(options);
        }
        catch (InvalidOperationException)
        {
            options.BindingFailed = true;
        }

        services.AddSingleton(options);

        services.AddOptions<SmtpOptions>()
            .Bind(configuration.GetSection($"{IdentityOptions.SectionName}:Smtp"))
            .Validate(value => !value.IsConfigured ||
                               string.Equals(value.Security, "StartTls", StringComparison.OrdinalIgnoreCase) ||
                               string.Equals(value.Security, "None", StringComparison.OrdinalIgnoreCase),
                "Modules:Identity:Smtp:Security 仅支持 StartTls 或 None。");
        services.AddOptions<AvatarEncoderOptions>().Bind(configuration.GetSection($"{IdentityOptions.SectionName}:FFmpeg"));

        services.AddSingleton<IdentityDatabase>();
        services.AddSingleton<IdentityInitialization>();
        services.AddSingleton<IdentityStore>();
        services.AddSingleton<IIdentityStore>(provider => provider.GetRequiredService<IdentityStore>());
        services.AddSingleton<IUserDirectory, UserDirectory>();
        services.AddSingleton<IUserSessionValidator, UserSessionValidator>();
        services.AddSingleton<UserSessionService>();
        services.AddSingleton<IUserAssetStore, UserAssetStore>();
        services.AddSingleton<IEmailSender, SmtpEmailSender>();
        services.AddSingleton<CodeSecrets>();
        services.AddScoped<IdentityService>();
        services.AddSingleton<IdentityAdminStore>();
        services.AddSingleton<AvatarProvider>();
        services.AddSingleton<AvatarEncoder>();
        if (options is { Enabled: true, BindingFailed: false })
        {
            services.AddHostedService(provider => provider.GetRequiredService<IdentityInitialization>());
            services.AddHostedService<IdentityMaintenanceWorker>();
        }

        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, UserSessionAuthenticationHandler>(
            UserAuthorization.Scheme, _ => { });
        services.AddAuthorization(auth => auth.AddPolicy(UserAuthorization.Policy, policy => policy
            .AddAuthenticationSchemes(UserAuthorization.Scheme)
            .RequireAuthenticatedUser()));
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, AuthorizationResultHandler>();

        services.AddHttpClient(AvatarProvider.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(2);
            client.MaxResponseContentBufferSize = AvatarLimits.MaxBytes;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false
        });

        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, IdentityJsonContext.Default));

        services.AddRateLimiter(limits =>
        {
            AddIpPolicy(limits, "identity-auth", 20, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "identity-email", 5, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "identity-read", 120, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "identity-write", 60, TimeSpan.FromMinutes(1));
            AddIpPolicy(limits, "identity-admin", 30, TimeSpan.FromMinutes(1));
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