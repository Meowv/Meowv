using System.Globalization;
using System.Net;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;

namespace Meowv.Api.Infrastructure;

public static class InfrastructureRegistration
{
    public static IServiceCollection AddMeowvInfrastructure(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddSingleton<ApiPaths>();
        services.AddSingleton<SqliteConnectionFactory>();
        services.AddSingleton<IUserSessionAccessor, UserSessionAccessor>();
        services.AddSingleton<UserSessionEvents>();
        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = 1;
            options.KnownIPNetworks.Clear();
            options.KnownProxies.Clear();
            options.KnownProxies.Add(IPAddress.Loopback);
            options.KnownProxies.Add(IPAddress.IPv6Loopback);
        });
        services.AddOptions<SecurityOptions>().Bind(configuration.GetSection("Security")).Validate(value => !string.IsNullOrWhiteSpace(value.BootstrapToken) && value.BootstrapToken.Length is >= 32 and <= 1024, "请配置至少 32 字符的 Security:BootstrapToken。开发密钥应放入 appsettings.Development.json，生产通过环境变量提供。").ValidateOnStart();
        services.AddSingleton(TimeProvider.System);
        services.AddSingleton<ModuleRegistry>();
        services.ConfigureHttpJsonOptions(options => options.SerializerOptions.TypeInfoResolverChain.Insert(0, ApiJsonContext.Default));
        services.Configure<RouteHandlerOptions>(options => options.ThrowOnBadRequest = true);
        var cors = new ApiCorsOptions();
        configuration.GetSection("Cors").Bind(cors);
        if (!ApiCorsOptions.IsValid(cors)) throw new InvalidOperationException("Cors:AllowedOrigins 必须是精确的 http/https Origin。");
        services.Configure<ApiCorsOptions>(configuration.GetSection("Cors"));
        services.AddCors(options =>
        {
            options.AddDefaultPolicy(policy => policy.WithOrigins(cors.AllowedOrigins).AllowAnyHeader().AllowAnyMethod());
            // Cookie 会话的跨域开发调试需要显式凭据；来源仍是精确白名单，不使用通配符。
            options.AddPolicy(ApiAuthorization.CorsPolicy, policy => policy.WithOrigins(cors.AllowedOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials());
        });
        services.AddAuthentication()
            .AddScheme<AuthenticationSchemeOptions, AccessCodeAuthenticationHandler>(ApiAuthorization.AccessCodeScheme, _ => { })
            .AddScheme<AuthenticationSchemeOptions, ManagementAuthenticationHandler>(ApiAuthorization.ManagementScheme, _ => { });
        services.AddAuthorization(options =>
        {
            options.DefaultPolicy = new AuthorizationPolicyBuilder(ApiAuthorization.AccessCodeScheme).RequireAuthenticatedUser().Build();
            options.AddPolicy(ApiAuthorization.AccessCodePolicy, policy => policy.AddAuthenticationSchemes(ApiAuthorization.AccessCodeScheme).RequireAuthenticatedUser());
            options.AddPolicy(ApiAuthorization.ManagementPolicy, policy => policy.AddAuthenticationSchemes(ApiAuthorization.ManagementScheme).RequireAuthenticatedUser());
        });
        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            options.OnRejected = async (context, _) =>
            {
                var http = context.HttpContext;
                if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
                    http.Response.Headers.RetryAfter = Math.Ceiling(retryAfter.TotalSeconds).ToString(CultureInfo.InvariantCulture);
                await ApiProblems.Create(http, StatusCodes.Status429TooManyRequests,
                    "rate_limited", "请求过于频繁，请稍后重试。").ExecuteAsync(http);
            };
            options.AddPolicy("api-auth", context => RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true
            }));
            options.AddPolicy("setup-ui", context => RateLimitPartition.GetFixedWindowLimiter(context.Connection.RemoteIpAddress?.ToString() ?? "unknown", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 60, Window = TimeSpan.FromMinutes(1), QueueLimit = 0, AutoReplenishment = true
            }));
        });
        return services;
    }
}