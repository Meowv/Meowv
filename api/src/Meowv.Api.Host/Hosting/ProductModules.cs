namespace Meowv.Api.Host.Hosting;

internal static class ProductModules
{
    internal static void AddMeowvModules(this WebApplicationBuilder builder)
    {
        builder.AddMeowvOSModule();
        builder.AddMusicModule();
        builder.AddChatModule();
        builder.AddCameraModule();
    }

    internal static void MapMeowvModules(this WebApplication app)
    {
        var v1 = app.MapGroup("/api/v1");
        v1.MapMeowvOSModule();
        v1.MapMusicModule();
        v1.MapChatModule();
        v1.MapCameraModule();
    }
}
