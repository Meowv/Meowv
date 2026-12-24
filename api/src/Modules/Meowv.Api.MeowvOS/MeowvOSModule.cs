namespace Meowv.Api.MeowvOS;

public static class MeowvOSModule
{
    public static void AddMeowvOSModule(this WebApplicationBuilder builder)
    {
        builder.Services.AddMeowvOSServices(builder.Configuration);
        builder.Services.AddSingleton(new ModuleRegistration(
            "os", "MeowvOS 桌面与系统服务。",
            services => services.GetRequiredService<MeowvOSInitialization>().State,
            app => app.UseMiddleware<MeowvOSRequestMiddleware>()));
    }

    public static void MapMeowvOSModule(this RouteGroupBuilder api)
    {
        var endpoints = api.MapGroup("").WithMetadata(new EndpointModuleMetadata("os"));
        var account = endpoints.MapGroup("").WithMetadata(ModuleEndpointAvailability.Ready);
        account.MapStatisticsEndpoints();
        LayoutEndpoints.MapLayoutEndpoints(account);
        PreferencesEndpoints.MapPreferencesEndpoints(account);
        CatalogEndpoints.MapCatalogEndpoints(account);
        account.MapCatalogManagementEndpoints();
        FaviconEndpoints.MapFaviconEndpoints(endpoints);
        WeatherEndpoints.MapWeatherEndpoints(endpoints);
        TrendingEndpoints.MapTrendingEndpoints(endpoints);
        WallpaperEndpoints.MapWallpaperEndpoints(endpoints);
    }
}