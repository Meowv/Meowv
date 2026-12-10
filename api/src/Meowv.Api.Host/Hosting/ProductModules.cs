namespace Meowv.Api.Host.Hosting;

internal static class ProductModules
{
    internal static void AddMeowvModules(this WebApplicationBuilder builder)
    {
        // Identity 先注册：其他模块的授权表以平台账户为外键。
        builder.AddIdentityModule();
        builder.AddMeowvOSModule();
        builder.AddMusicModule();
        builder.AddChatModule();
        builder.AddCameraModule();
    }

    internal static void MapMeowvModules(this WebApplication app)
    {
        var v1 = app.MapGroup("/api/v1");
        v1.MapIdentityModule();
        v1.MapMeowvOSModule();
        v1.MapMusicModule();
        v1.MapChatModule();
        v1.MapCameraModule();
    }
}