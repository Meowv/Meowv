using System.Threading.RateLimiting;

namespace Meowv.Api.Chat;

internal static class ChatRegistration
{
    public static IServiceCollection AddChatModule(this IServiceCollection services, IConfiguration configuration)
    {
        var options = new ChatOptions();
        try
        {
            configuration.GetSection("Modules:Chat").Bind(options);
        }
        catch (InvalidOperationException)
        {
            options.BindingFailed = true;
        }

        services.AddSingleton(options);
        services.AddSingleton<MessageStore>();
        services.AddSingleton<ChatPresenceService>();
        services.AddSingleton<ChatSendLimiter>();
        services.AddSingleton<ChatBroadcastQueue>();
        services.AddSingleton<ChatService>();
        services.AddSingleton<ModerationService>();
        services.AddSingleton<ChatRuntime>();
        if (options is { Enabled: true, BindingFailed: false })
        {
            services.AddSingleton<IUserSessionObserver>(provider => provider.GetRequiredService<ChatPresenceService>());
            services.AddSingleton<IUserProfileObserver>(provider => provider.GetRequiredService<ChatPresenceService>());
            services.AddHostedService<ChatInitializer>();
            services.AddHostedService<ChatMaintenanceWorker>();
            services.AddHostedService<ChatBroadcastWorker>();
        }

        services.ConfigureHttpJsonOptions(json => json.SerializerOptions.TypeInfoResolverChain.Add(ChatJsonContext.Default));
        services.AddSignalR(hub =>
        {
            hub.MaximumReceiveMessageSize = 16 * 1024;
            hub.MaximumParallelInvocationsPerClient = 1;
            hub.EnableDetailedErrors = false;
        }).AddJsonProtocol(json => json.PayloadSerializerOptions.TypeInfoResolver = ChatJsonContext.Default);

        services.AddRateLimiter(limits =>
        {
            limits.AddPolicy("chat-http", context => RateLimitPartition.GetFixedWindowLimiter(Ip(context), _ => new FixedWindowRateLimiterOptions
                { PermitLimit = 180, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            limits.AddPolicy("chat-admin-auth", context => RateLimitPartition.GetFixedWindowLimiter(Ip(context), _ => new FixedWindowRateLimiterOptions
                { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            limits.AddPolicy("chat-admin-write", context => RateLimitPartition.GetFixedWindowLimiter(Ip(context), _ => new FixedWindowRateLimiterOptions
                { PermitLimit = 30, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });
        return services;
    }

    private static string Ip(HttpContext context)
    {
        return context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    }
}