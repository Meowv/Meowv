namespace Meowv.Api.Host.Hosting;

internal static class SystemRegistration
{
    internal static void AddMeowvSystem(this WebApplicationBuilder builder)
    {
        builder.Services.AddAuthModule();
        builder.Services.AddSingleton(new ModuleRegistration("auth", "应用授权码管理。"));
        builder.Services.AddSingleton(new ModuleRegistration("health", "服务存活探针。"));
        builder.Services.AddSingleton(new ModuleRegistration("diagnostics", "已加载模块与接口目录。"));
    }

    internal static void MapMeowvSystem(this WebApplication app)
    {
        var v1 = app.MapGroup("/api/v1");
        v1.MapGroup("").WithMetadata(new EndpointModuleMetadata("auth")).MapAccessCodeEndpoints();
        v1.MapGroup("").WithMetadata(new EndpointModuleMetadata("health")).MapHealthEndpoints();
        v1.MapGroup("").WithMetadata(new EndpointModuleMetadata("diagnostics")).MapModuleEndpoints();

        app.MapGroup("").WithMetadata(new EndpointModuleMetadata("auth")).MapSetupPage();
        app.MapGroup("").WithMetadata(new EndpointModuleMetadata("diagnostics")).MapDocumentationEndpoints();
    }
}
