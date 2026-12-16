namespace Meowv.Api.MeowvOS.Workspace;

internal static class WorkspaceRegistration
{
    public static IServiceCollection AddWorkspace(this IServiceCollection services)
    {
        services.AddSingleton<WorkspaceStore>();
        services.AddSingleton<IWorkspaceStore>(provider => provider.GetRequiredService<WorkspaceStore>());
        services.AddSingleton<IUserDisplayNameSource>(provider => provider.GetRequiredService<WorkspaceStore>());
        services.AddSingleton<ILayoutCodec, LayoutCodec>();
        services.AddScoped<PreferencesService>();
        services.AddScoped<LayoutService>();
        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Insert(0, WorkspaceJsonContext.Default));
        return services;
    }
}