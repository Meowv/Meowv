namespace Meowv.Api.Identity;

public static class IdentityModule
{
    public static void AddIdentityModule(this WebApplicationBuilder builder)
    {
        builder.Services.AddIdentityServices(builder.Configuration);
        builder.Services.AddSingleton(new ModuleRegistration(
            "identity", "平台账户、会话与用户资料。",
            services => services.GetRequiredService<IdentityInitialization>().State,
            app =>
            {
                app.UseMiddleware<TrustedOriginMiddleware>();
                app.UseMiddleware<IdentityMiddleware>();
            }));
    }

    public static void MapIdentityModule(this RouteGroupBuilder api)
    {
        var endpoints = api.MapGroup("").WithMetadata(new EndpointModuleMetadata("identity"), ModuleEndpointAvailability.Ready);
        endpoints.MapIdentityEndpoints();
        endpoints.MapUserEndpoints();
        endpoints.MapIdentityAdminEndpoints();
    }
}
