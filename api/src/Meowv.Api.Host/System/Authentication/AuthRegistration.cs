namespace Meowv.Api.Host.System.Authentication;

internal static class AuthRegistration
{
    public static IServiceCollection AddAuthModule(this IServiceCollection services)
    {
        services.AddSingleton<IAccessCodeService, AccessCodeService>();
        services.AddSingleton<IAccessCodeValidator>(provider => provider.GetRequiredService<IAccessCodeService>());
        services.AddHostedService<AuthInitializationService>();
        return services;
    }
}