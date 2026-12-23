using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera;

public static class CameraModule
{
    public static void AddCameraModule(this WebApplicationBuilder builder)
    {
        builder.Services.AddXiaomiCameraModule(builder.Configuration);
        builder.Services.AddSingleton(new ModuleRegistration(
            "camera", "小米摄像头登录、设备目录与实时播放。",
            services => services.GetRequiredService<XiaomiModuleRuntime>().State,
            app =>
            {
                app.UseMiddleware<TrustedOriginMiddleware>();
                app.UseMiddleware<CameraRequestMiddleware>();
            }));
    }

    public static void MapCameraModule(this RouteGroupBuilder api)
    {
        var endpoints = api.MapGroup("").WithMetadata(new EndpointModuleMetadata("camera"), ModuleEndpointAvailability.Ready);
        endpoints.MapCameraHealthEndpoints();
        endpoints.MapCameraAccessEndpoints();
        endpoints.MapDeviceEndpoints();
        endpoints.MapPlaybackEndpoints();
        endpoints.MapWebRtcEndpoints();
        endpoints.MapPtzEndpoints();
        endpoints.MapAccountEndpoints();
    }
}