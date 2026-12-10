using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;

namespace Meowv.Api.MeowvOS.Identity;

internal static class IdentityRegistration
{
    public static IServiceCollection AddIdentity(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<SmtpOptions>()
            .Bind(configuration.GetSection($"{MeowvOSOptions.SectionName}:Identity:Smtp"))
            .Validate(options => !options.IsConfigured ||
                                 string.Equals(options.Security, "StartTls", StringComparison.OrdinalIgnoreCase) ||
                                 string.Equals(options.Security, "None", StringComparison.OrdinalIgnoreCase),
                "Modules:MeowvOS:Identity:Smtp:Security 仅支持 StartTls 或 None。");
        services.AddSingleton<IIdentityStore, IdentityStore>();
        services.AddSingleton<IUserAssetStore, UserAssetStore>();
        services.AddSingleton<IEmailSender, SmtpEmailSender>();
        services.AddSingleton<CodeSecrets>();
        services.AddScoped<IdentityService>();

        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, AuthenticationHandler>(Policies.SchemeName, _ => { });
        services.AddAuthorization(auth =>
            auth.AddPolicy(Policies.User, policy => policy
                .AddAuthenticationSchemes(Policies.SchemeName)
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
        services.AddSingleton<AvatarProvider>();
        services.AddOptions<AvatarEncoderOptions>()
            .Bind(configuration.GetSection($"{MeowvOSOptions.SectionName}:Identity:FFmpeg"));
        services.AddSingleton<AvatarEncoder>();
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, IdentityJsonContext.Default));
        return services;
    }
}