namespace Meowv.Api.Modules.Studio.Api;

public sealed class StudioModule : IEndpointModule
{
    public string Name => "studio";

    public string Description => "Meowv Studio 后端服务。";

    public void ConfigureMiddleware(IApplicationBuilder application)
    {
        application.UseMiddleware<StudioRequestIdMiddleware>();
        application.UseMiddleware<StudioExceptionMiddleware>();
    }
}