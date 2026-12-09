
namespace Meowv.Api.Modules.OS.Api;

public sealed class OSModule : IEndpointModule
{
    public string Name => "os";

    public string Description => "Meowv OS 后端服务。";

    public void ConfigureMiddleware(IApplicationBuilder application)
    {
        application.UseMiddleware<OSRequestIdMiddleware>();
        application.UseMiddleware<OSExceptionMiddleware>();
    }
}