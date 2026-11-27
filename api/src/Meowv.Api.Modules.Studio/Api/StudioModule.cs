namespace Meowv.Api.Modules.Studio.Api;

public sealed class StudioModule : IEndpointModule
{
    public string Name => "studio";

    public string Description => "Studio 账号、会话、桌面布局与探索目录。";

    public void ConfigureMiddleware(IApplicationBuilder application)
    {
        application.UseMiddleware<StudioRequestIdMiddleware>();
        application.UseMiddleware<StudioExceptionMiddleware>();
    }
}
