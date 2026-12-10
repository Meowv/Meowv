namespace Meowv.Api.Music;

public static class MusicModule
{
    public static void AddMusicModule(this WebApplicationBuilder builder)
    {
        builder.Services.AddMusicModule(builder.Configuration);
        builder.Services.AddSingleton(new ModuleRegistration(
            "music", "音乐搜索、候选与播放资源解析。",
            services =>
            {
                var state = services.GetRequiredService<MusicRuntime>().State;
                if (state != ModuleState.Ready) return state;
                var catalog = services.GetRequiredService<MusicCatalog>();
                if (catalog.Status("ready") == "degraded" || catalog.HasUnhealthyProvider)
                    return ModuleState.Degraded;
                return state;
            },
            app => app.UseMiddleware<MusicMiddleware>()));
    }

    public static void MapMusicModule(this RouteGroupBuilder api)
    {
        var endpoints = api.MapGroup("").WithMetadata(new EndpointModuleMetadata("music"));
        endpoints.MapMusicHealthEndpoints();
        endpoints.MapMusicCatalogEndpoints();
        endpoints.MapPlaybackEndpoints();
        endpoints.MapLyricsEndpoints();
        endpoints.MapRecommendationEndpoints();
        endpoints.MapChartEndpoints();
        endpoints.MapDeviceEndpoints();
        endpoints.MapAccountEndpoints();
    }
}