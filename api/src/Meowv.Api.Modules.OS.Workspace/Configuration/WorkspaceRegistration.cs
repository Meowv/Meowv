namespace Meowv.Api.Modules.OS.Workspace.Configuration;

public static class WorkspaceRegistration
{
    public static IServiceCollection AddOSWorkspaceModule(this IServiceCollection services)
    {
        services.AddSingleton<IOSWorkspaceStore, OSWorkspaceStore>();
        services.AddSingleton<IOSLayoutCodec, OSLayoutCodec>();
        services.AddScoped<OSPreferencesService>();
        services.AddScoped<OSLayoutService>();
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, WorkspaceJsonContext.Default));
        return services;
    }
}
