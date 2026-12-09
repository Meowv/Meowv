using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;

namespace Meowv.Api.Modules.OS.Identity.Configuration;

public static class IdentityRegistration
{
    public static IServiceCollection AddOSIdentityModule(this IServiceCollection services, IConfiguration configuration)
    {
        var smtp = new OSSmtpOptions();
        configuration.GetSection($"{OSOptions.SectionName}:Smtp").Bind(smtp);
        if (smtp.IsConfigured && !string.Equals(smtp.Security, "StartTls", StringComparison.OrdinalIgnoreCase) && !string.Equals(smtp.Security, "None", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Modules:MeowvOS:Smtp:Security 仅支持 StartTls 或 None。");

        services.AddSingleton(smtp);
        services.AddSingleton<IOSStore, OSAccountStore>();
        services.AddSingleton<IOSUserAssetStore, OSUserAssetStore>();
        services.AddSingleton<IOSEmailSender, OSSmtpEmailSender>();
        services.AddSingleton<OSCodeSecrets>();
        services.AddScoped<OSAuthService>();

        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, OSAuthenticationHandler>(OSPolicies.SchemeName, _ => { });
        services.AddAuthorization(auth =>
            auth.AddPolicy(OSPolicies.User, policy => policy
                .AddAuthenticationSchemes(OSPolicies.SchemeName)
                .RequireAuthenticatedUser()));
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, OSAuthorizationResultHandler>();

        services.AddHttpClient(OSAvatarProvider.ClientName, client =>
        {
            client.Timeout = TimeSpan.FromSeconds(2);
            client.MaxResponseContentBufferSize = OSDesktopLimits.MaxAvatarBytes;
        }).ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
        {
            AllowAutoRedirect = false,
            UseCookies = false
        });
        services.AddSingleton<OSAvatarProvider>();
        services.AddSingleton<OSAvatarEncoder>();
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, IdentityJsonContext.Default));
        return services;
    }
}
