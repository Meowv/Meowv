namespace Meowv.Api.Chat;

public static class ChatModule
{
    public static void AddChatModule(this WebApplicationBuilder builder)
    {
        builder.Services.AddChatModule(builder.Configuration);
        builder.Services.AddSingleton(new ModuleRegistration(
            "chat", "匿名公共聊天室、历史消息与内容管理。",
            services => services.GetRequiredService<ChatRuntime>().State,
            app => app.UseMiddleware<ChatMiddleware>()));
    }

    public static void MapChatModule(this RouteGroupBuilder api)
    {
        var endpoints = api.MapGroup("").WithMetadata(new EndpointModuleMetadata("chat"), ModuleEndpointAvailability.Ready);
        endpoints.MapChatHealthEndpoints();
        endpoints.MapGuestEndpoints();
        endpoints.MapMessageEndpoints();
        endpoints.MapPresenceEndpoints();
        endpoints.MapModerationEndpoints();
        endpoints.MapHub<ChatHub>("/chat/hub", transport => transport.CloseOnAuthenticationExpiration = true)
            .WithSummary("SignalR 实时消息通道。")
            .RequireAuthorization(ChatGuestAuthenticationHandler.SchemeName)
            .WithMetadata(new EndpointAccessMetadata("ChatGuest 匿名会话 Cookie + 可信 Origin"))
            .RequireRateLimiting("chat-http");
    }
}