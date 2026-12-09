using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Meowv.Api.SharedKernel;
using Meowv.Api.Platform;
using Meowv.Api.ControlPlane.Auth;
using Meowv.Api.ControlPlane.Diagnostics;
using Meowv.Api.ControlPlane.Health;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Options;
using Meowv.Api.Modules.XiaomiCamera;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http.Metadata;
using Microsoft.AspNetCore.Mvc;

var root = Path.Combine(Path.GetTempPath(), "meowv-api-check-" + Guid.NewGuid().ToString("N"));
Directory.CreateDirectory(root);
var names = new[] { "DOTNET_ENVIRONMENT", "ASPNETCORE_ENVIRONMENT", "Tools__FFmpeg__Path" };
var saved = names.ToDictionary(name => name, Environment.GetEnvironmentVariable);
var oldDirectory = Environment.CurrentDirectory;
try
{
    const string management = "YOUR_SYNTHETIC_MANAGEMENT_TOKEN_FOR_TESTS_ONLY";
    File.WriteAllText(Path.Combine(root, "appsettings.json"), """
                                                              {"ConnectionStrings":{"DefaultConnection":"Data Source=state folder/api.db"},
                                                               "Security":{"BootstrapToken":""},"Modules":{"XiaomiCamera":{"Enabled":false}},
                                                               "Tools":{"FFmpeg":{"Path":"public"}},"Cors":{"AllowedOrigins":["http://localhost:4001"]}}
                                                              """);
    File.WriteAllText(Path.Combine(root, "appsettings.Development.json"), """
                                                                          {"Security":{"BootstrapToken":"__management__"},"Tools":{"FFmpeg":{"Path":"development"}},
                                                                           "Modules":{"XiaomiCamera":{"Media":{"Profile":"development"}}}}
                                                                          """.Replace("__management__", management));

    void Check(bool condition, string description)
    {
        if (!condition) throw new Exception(description);
    }

    Environment.SetEnvironmentVariable("DOTNET_ENVIRONMENT", "Development");
    Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Development");
    Environment.CurrentDirectory = Path.GetTempPath();
    var dev = ApiConfiguration.CreateBuilder(["--contentRoot", root]);
    Check(dev.Configuration["Tools:FFmpeg:Path"] == "development", "Development overlay");
    Environment.SetEnvironmentVariable("Tools__FFmpeg__Path", "environment");
    var env = ApiConfiguration.CreateBuilder(["--contentRoot", root]);
    Check(env.Configuration["Tools:FFmpeg:Path"] == "environment", "Environment precedence");
    var cli = ApiConfiguration.CreateBuilder(["--contentRoot", root, "--Tools:FFmpeg:Path", "command"]);
    Check(cli.Configuration["Tools:FFmpeg:Path"] == "command", "Command-line precedence");
    Environment.SetEnvironmentVariable("Tools__FFmpeg__Path", null);
    Environment.SetEnvironmentVariable("DOTNET_ENVIRONMENT", "Production");
    Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Production");
    var production = ApiConfiguration.CreateBuilder(["--contentRoot", root]);
    Check(production.Configuration["Security:BootstrapToken"] == "", "Production must ignore dev secrets");
    Environment.SetEnvironmentVariable("DOTNET_ENVIRONMENT", "Development");
    Environment.SetEnvironmentVariable("ASPNETCORE_ENVIRONMENT", "Development");
    FfmpegPathChecks.Run(root);
    await ModuleInitializationChecks.RunAsync(root);
    await MusicChecks.RunAsync(root);
    var builder = ApiConfiguration.CreateBuilder(["--contentRoot", root]);
    builder.Logging.ClearProviders();
    builder.Services.AddApiServices(builder.Configuration);
    builder.Services.AddSingleton<CountingAccessCodeService>();
    builder.Services.AddSingleton<IAccessCodeService>(provider => provider.GetRequiredService<CountingAccessCodeService>());
    builder.Services.AddXiaomiCameraModule(builder.Configuration);
    builder.Services.AddSingleton<IEndpointModule, AuthModule>();
    builder.Services.AddSingleton<IEndpointModule, DiagnosticsModule>();
    builder.Services.AddSingleton<IEndpointModule, HealthModule>();
    builder.Services.AddSingleton<IEndpointModule, FirstProbeModule>();
    builder.Services.AddSingleton<IEndpointModule, SecondProbeModule>();
    builder.Services.ConfigureHttpJsonOptions(options => options.SerializerOptions.TypeInfoResolverChain.Insert(0, ProbeJsonContext.Default));
    builder.Services.AddApiControllers();
    await using var app = builder.Build();
    app.Urls.Add("http://127.0.0.1:0");
    app.Use(async (context, next) =>
    {
        // 模拟绕过本机代理的外部连接，验证客户端不能自行伪造转发身份。
        if (context.Request.Path == "/api/proxy/untrusted")
            context.Connection.RemoteIpAddress = IPAddress.Parse("203.0.113.9");
        await next(context);
    });
    app.UseForwardedHeaders();
    app.UseRouting();
    app.UseCors();
    app.UseRateLimiter();
    foreach (var module in app.Services.GetRequiredService<IEnumerable<IEndpointModule>>())
    {
        module.ConfigureMiddleware(app);
        module.MapEndpoints(app.MapGroup("").WithMetadata(new EndpointModuleMetadata(module.Name)));
    }
    app.UseAuthentication();
    app.UseAuthorization();

    app.MapApiControllers();
    app.MapGet("/api/proxy/{kind}", (HttpContext context) => $"{context.Connection.RemoteIpAddress}|{context.Request.Scheme}")
        .WithSummary("Synthetic forwarded-identity probe.").AllowAnonymous();
    using var startupTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
    await app.StartAsync(startupTimeout.Token);
    var apiRoutes = app.Services.GetRequiredService<EndpointDataSource>().Endpoints.OfType<RouteEndpoint>()
        .Concat(app.Services.GetServices<Microsoft.AspNetCore.Routing.CompositeEndpointDataSource>()
            .SelectMany(source => source.Endpoints).OfType<RouteEndpoint>())
        .Where(endpoint => endpoint.RoutePattern.RawText is { } path &&
            (path.StartsWith("/api/", StringComparison.Ordinal) || path.StartsWith("api/", StringComparison.Ordinal)))
        .Distinct().ToArray();
    foreach (var route in apiRoutes)
    {
        var declared = route.Metadata.GetMetadata<IAllowAnonymous>() is not null ||
                       route.Metadata.GetOrderedMetadata<IAuthorizeData>().Any() ||
                       route.Metadata.GetMetadata<EndpointAccessMetadata>() is not null;
        Check(declared, "API endpoint must declare authorization metadata: " + route.RoutePattern.RawText);
        Check(!string.IsNullOrWhiteSpace(route.Metadata.GetMetadata<IEndpointSummaryMetadata>()?.Summary),
            "API endpoint must declare a summary: " + route.RoutePattern.RawText);
    }
    var mvcProbe = apiRoutes.Single(route => route.RoutePattern.RawText is "/api/first/mvc-probe" or "api/first/mvc-probe");
    Check(mvcProbe.Metadata.GetMetadata<EndpointModuleMetadata>()?.Name == "first", "MVC module metadata");
    Check(mvcProbe.Metadata.GetMetadata<EndpointAccessMetadata>()?.Requirement == "播放票据", "MVC access metadata");
    Check(mvcProbe.Metadata.GetMetadata<XiaomiEndpointMetadata>() is not null, "MVC module marker metadata");
    Check(mvcProbe.Metadata.GetMetadata<IEndpointSummaryMetadata>()?.Summary == "MVC probe", "MVC summary metadata");
    using var client = new HttpClient(new HttpClientHandler { UseProxy = false }) { BaseAddress = new Uri(app.Urls.Single()), Timeout = TimeSpan.FromSeconds(10) };
    Check((await client.GetAsync("/api/health")).StatusCode == HttpStatusCode.OK, "Anonymous health");
    using (var catalogResponse = await client.GetAsync("/api/modules"))
    {
        Check(catalogResponse.StatusCode == HttpStatusCode.OK && catalogResponse.Headers.CacheControl?.NoStore == true,
            "Module endpoint catalog must be available without stale caching");
        using var catalog = JsonDocument.Parse(await catalogResponse.Content.ReadAsStringAsync());
        var modules = catalog.RootElement.EnumerateArray().ToArray();

        JsonElement FindRoute(string module, string path) => modules.Single(item => item.GetProperty("name").GetString() == module)
            .GetProperty("endpoints").EnumerateArray().Single(item => item.GetProperty("path").GetString() == path);

        Check(!modules.Any(module => module.GetProperty("name").GetString() == "xiaomi-camera"), "Disabled module is absent from catalog");
        Check(FindRoute("health", "/api/health").GetProperty("authorization").GetString() == "匿名", "Anonymous catalog entry");
        Check(FindRoute("auth", "/api/auth/access-code").GetProperty("authorization").GetString() == "管理密钥", "Inherited management policy entry");
        Check(FindRoute("first", "/api/first/probe").GetProperty("authorization").GetString() == "通用授权码", "Default authorization entry");
        Check(FindRoute("first", "/api/first/public").GetProperty("authorization").GetString() == "匿名", "AllowAnonymous overrides standard authorization");
        Check(FindRoute("first", "/api/compat/probe").GetProperty("authorization").GetString() == "通用授权码", "Ownership does not depend on path prefix");
        Check(FindRoute("second", "/api/second/media/{ticket}").GetProperty("authorization").GetString() == "播放票据", "Custom media access is not mislabeled anonymous");
        Check(FindRoute("second", "/api/second/probe").GetProperty("methods")[0].GetString() == "POST", "Catalog contains HTTP methods");
        Check(FindRoute("diagnostics", "/api/docs").GetProperty("methods")[0].GetString() == "GET", "Catalog includes its own page");
        Check(FindRoute("health", "/api/health").GetProperty("description").GetString() is { Length: > 0 },
            "Catalog exposes a non-empty endpoint description");
        Check(FindRoute("diagnostics", "/api/docs").GetProperty("description").GetString()!.Contains("接口目录", StringComparison.Ordinal),
            "Catalog description follows the endpoint, not the module");

        // 目录整体快照：模块集合与每模块端点路径集合与迁移前基线一致。
        var expected = new Dictionary<string, string[]>(StringComparer.Ordinal)
        {
            ["auth"] = ["/api/auth/access-code", "/api/auth/access-code/rotate", "/api/v1/setup/access-code", "/api/v1/setup/access-code/rotate", "/setup"],
            ["diagnostics"] = ["/api/docs", "/api/modules", "/api/v1/system/docs", "/api/v1/system/modules"],
            ["first"] = ["/api/compat/probe", "/api/first/limited", "/api/first/mvc-body", "/api/first/mvc-probe", "/api/first/probe", "/api/first/public"],
            ["health"] = ["/api/health", "/api/v1/system/health/live"],
            ["second"] = ["/api/second/media/{ticket}", "/api/second/probe"],
        };
        Check(modules.Length == expected.Count, "Catalog module count matches baseline");
        foreach (var (name, expectedPaths) in expected)
        {
            var actual = modules.Single(item => item.GetProperty("name").GetString() == name)
                .GetProperty("endpoints").EnumerateArray().Select(e => e.GetProperty("path").GetString())
                .OrderBy(p => p, StringComparer.Ordinal).ToArray();
            Check(actual.SequenceEqual(expectedPaths.OrderBy(p => p, StringComparer.Ordinal)), "Catalog endpoint set matches baseline: " + name);
        }
    }

    using (var docs = await client.GetAsync("/api/docs"))
    {
        var html = await docs.Content.ReadAsStringAsync();
        Check(docs.StatusCode == HttpStatusCode.OK && html.Contains("筛选模块", StringComparison.Ordinal), "Browser-readable endpoint catalog");
        Check(html.Contains("接口描述", StringComparison.Ordinal), "Catalog page renders the endpoint description column");
    }
    using (var setupPage = await client.GetAsync("/setup"))
    {
        Check(setupPage.StatusCode == HttpStatusCode.OK && setupPage.Headers.CacheControl?.NoStore == true,
            "Unified setup page must be available without caching");
        Check((await setupPage.Content.ReadAsStringAsync()).Contains("接入摄像头"), "Unified setup includes camera initialization");
    }

    async Task<string> ForwardedIdentity(string kind, string forwardedFor)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/proxy/" + kind);
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        request.Headers.Add("X-Forwarded-Proto", "https");
        using var response = await client.SendAsync(request);
        return await response.Content.ReadAsStringAsync();
    }

    Check(await ForwardedIdentity("trusted", "192.0.2.1") == "192.0.2.1|https", "Loopback proxy identity");
    Check(await ForwardedIdentity("trusted", "192.0.2.2") == "192.0.2.2|https", "Distinct forwarded clients");
    Check(await ForwardedIdentity("trusted", "198.51.100.1, 192.0.2.3") == "192.0.2.3|https", "Only the nearest forwarded hop is trusted");
    Check(await ForwardedIdentity("untrusted", "192.0.2.1") == "203.0.113.9|http", "Untrusted peer cannot spoof forwarded identity");

    async Task<HttpStatusCode> AttemptManagement(string forwardedFor)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code");
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    for (var i = 0; i < 60; i++)
        Check(await AttemptManagement("192.0.2.10") == HttpStatusCode.Unauthorized, "Requests below /setup read quota reach authentication");
    Check(await AttemptManagement("192.0.2.10") == HttpStatusCode.TooManyRequests, "Setup read quota returns 429");
    Check(await AttemptManagement("192.0.2.11") == HttpStatusCode.Unauthorized, "Another forwarded client retains its own quota");

    async Task<HttpStatusCode> AttemptRotate(string forwardedFor)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code/rotate");
        request.Headers.Add("X-Forwarded-For", forwardedFor);
        using var response = await client.SendAsync(request);
        return response.StatusCode;
    }

    for (var i = 0; i < 10; i++)
        Check(await AttemptRotate("192.0.2.20") == HttpStatusCode.Unauthorized, "Management writes below strict quota reach authentication");
    Check(await AttemptRotate("192.0.2.20") == HttpStatusCode.TooManyRequests, "Management writes keep the strict quota");
    var codes = app.Services.GetRequiredService<IAccessCodeService>();
    var database = app.Services.GetRequiredService<ApiDatabase>();
    Check(codes.GetVersion() == 0, "Fresh install must not import an old code");
    using (var initial = database.OpenConnection())
    using (var command = initial.CreateCommand())
    {
        command.CommandText = "SELECT COUNT(*) FROM sqlite_master WHERE name = 'xiaomi_camera_state';";
        Check((long)command.ExecuteScalar()! == 0, "Authentication does not create camera storage");
    }

    var unauthorized = await client.GetAsync("/api/first/probe");
    Check(unauthorized.StatusCode == HttpStatusCode.Unauthorized && unauthorized.Headers.WwwAuthenticate.Any(), "Missing code challenge");
    Check((await client.PostAsync("/api/second/probe", new StringContent("invalid JSON", Encoding.UTF8, "application/json"))).StatusCode == HttpStatusCode.Unauthorized,
        "Authenticate before body binding");
    Check((await client.PostAsync("/api/first/mvc-body", new StringContent("invalid JSON", Encoding.UTF8, "application/json"))).StatusCode == HttpStatusCode.Unauthorized,
        "MVC authenticates before model binding");
    using var invalidAdmin = new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code");
    invalidAdmin.Headers.Add("X-Api-Bootstrap-Token", "YOUR_SYNTHETIC_INVALID_MANAGEMENT_TOKEN");
    Check((await client.SendAsync(invalidAdmin)).StatusCode == HttpStatusCode.Unauthorized, "Invalid management key rejected");

    async Task<string?> Manage(string suffix)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code" + suffix);
        request.Headers.Add("X-Api-Bootstrap-Token", management);
        var response = await client.SendAsync(request);
        Check(response.StatusCode == HttpStatusCode.OK, "Management request");
        Check(response.Headers.CacheControl?.NoStore == true, "Secret response must not cache");
        using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync());
        return document.RootElement.GetProperty("accessCode").GetString();
    }

    var code = await Manage("");
    Check(!string.IsNullOrWhiteSpace(code) && await Manage("") is null, "One-time code display");
    var codeChecks = app.Services.GetRequiredService<CountingAccessCodeService>();
    async Task CheckNoAccessCodeVerification(HttpRequestMessage request, HttpStatusCode expected, string description)
    {
        using (request)
        {
            var before = codeChecks.VerificationCount;
            using var response = await client.SendAsync(request);
            Check(response.StatusCode == expected, description + ": status");
            Check(codeChecks.VerificationCount == before, description + ": must not verify access codes");
        }
    }

    // 已有授权码时，匿名、票据和管理接口仍不能因额外 Bearer 头触发慢哈希。
    foreach (var bearer in new[] { code!, "YOUR_SYNTHETIC_INVALID_ACCESS_CODE" })
    {
        foreach (var path in new[] { "/api/health", "/api/modules", "/api/docs", "/setup", "/api/first/public", "/api/second/media/synthetic-ticket", "/missing" })
        {
            var request = new HttpRequestMessage(HttpMethod.Get, path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
            await CheckNoAccessCodeVerification(request, path == "/missing" ? HttpStatusCode.NotFound : HttpStatusCode.OK,
                "Unprotected request " + path);
        }

        var managementRequest = new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code");
        managementRequest.Headers.Add("X-Api-Bootstrap-Token", management);
        managementRequest.Headers.Authorization = new AuthenticationHeaderValue("Bearer", bearer);
        await CheckNoAccessCodeVerification(managementRequest, HttpStatusCode.OK, "Management scheme ignores extra Bearer");
    }

    // 限流在真实认证之前拒绝超额请求，拒绝后不再进行昂贵的校验。
    for (var i = 0; i < 11; i++)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "/api/first/limited");
        request.Headers.Add("X-Forwarded-For", "192.0.2.12");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", "YOUR_SYNTHETIC_INVALID_ACCESS_CODE");
        var before = codeChecks.VerificationCount;
        using var response = await client.SendAsync(request);
        Check(response.StatusCode == (i < 10 ? HttpStatusCode.Unauthorized : HttpStatusCode.TooManyRequests),
            "Protected requests are rate limited before authentication");
        Check(codeChecks.VerificationCount == before + (i < 10 ? 1 : 0), "Only admitted protected requests verify access codes");
    }

    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", code);
    await CheckNoAccessCodeVerification(new HttpRequestMessage(HttpMethod.Post, "/api/auth/access-code"), HttpStatusCode.Unauthorized,
        "Application code cannot replace the management key");
    var beforeAuthorized = codeChecks.VerificationCount;
    Check((await client.GetAsync("/api/first/probe")).StatusCode == HttpStatusCode.OK, "First module authorization");
    Check(codeChecks.VerificationCount == beforeAuthorized + 1, "Protected endpoint verifies the application code");
    var mvcBody = await client.PostAsync("/api/first/mvc-body", new StringContent("{\"value\":\"ok\"}", Encoding.UTF8, "application/json"));
    var mvcBodyText = await mvcBody.Content.ReadAsStringAsync();
    Check(mvcBody.StatusCode == HttpStatusCode.OK && mvcBodyText.Trim('"') == "ok", "MVC source-generated body binding");
    Check((await client.PostAsync("/api/second/probe", new StringContent("{\"value\":\"ok\"}", Encoding.UTF8, "application/json"))).StatusCode == HttpStatusCode.OK,
        "Same code authorizes second module");
    Check(codes.Verify(code, out var version), "Stored code verification");
    Check(File.Exists(Path.Combine(root, "state folder/api.db")), "Database rooted independently of working directory");
    var fresh = new AccessCodeService(database);
    Check(fresh.Verify(code, out var persistedVersion) && persistedVersion == version, "Code persistence across service reconstruction");
    var paths = app.Services.GetRequiredService<ApiPaths>();
    Check(paths.Resolve(Path.Combine(root, "absolute folder")) == Path.Combine(root, "absolute folder"), "Absolute path");
    var options = new XiaomiCameraOptions(
        Options.Create(new XiaomiModuleOptions { Media = new() { Profile = "development" } }),
        Options.Create(new FfmpegOptions { Path = "missing tool/ffmpeg" }),
        paths);
    Check(options.FfmpegPath == Path.Combine(root, "missing tool/ffmpeg") && options.TempDirectory == Path.GetTempPath(), "Module path normalization");
    try
    {
        _ = new XiaomiFfmpegResolver(options, paths, app.Environment);
        throw new Exception("Explicit missing FFmpeg must not fall back");
    }
    catch (InvalidOperationException)
    {
    }

    var cache = new XiaomiCredentialCache(database);
    var credentials = new XiaomiCloudCredentials("synthetic-user", "synthetic-cuser", Convert.ToBase64String([1, 2, 3]), "SYNTHETIC_SERVICE_TOKEN", "cn");
    cache.Save(credentials);
    Check(cache.TryLoad() == credentials, "Cloud session storage round trip without a data key");
    Check(new XiaomiCredentialCache(database).TryLoad() == credentials, "Cloud session persistence across service reconstruction");
    using var tickets = new XiaomiPlaybackTicketService(cache, codes);
    var target = new XiaomiPlaybackTarget("synthetic-device", cache.GetSessionVersion(), Guid.NewGuid());
    var ticket = tickets.Create(target, version);
    Check(ticket is not null && tickets.TryGetPlayback(ticket, out _), "Ticket creation");
    var rotated = await Manage("/rotate");
    Check(rotated != code && !codes.Verify(code, out _) && codes.Verify(rotated, out _), "Global rotation");
    Check(!tickets.TryGetPlayback(ticket!, out _), "Rotation revokes media tickets");
    Check((await client.GetAsync("/api/first/probe")).StatusCode == HttpStatusCode.Unauthorized, "Old code revoked in first module");
    Check((await client.PostAsync("/api/second/probe", new StringContent("{\"value\":\"ok\"}", Encoding.UTF8, "application/json"))).StatusCode == HttpStatusCode.Unauthorized,
        "Old code revoked in second module");
    client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", rotated);
    Check((await client.GetAsync("/api/first/probe")).StatusCode == HttpStatusCode.OK, "New code accepted");
    var newTicket = tickets.Create(target, codes.GetVersion());
    cache.Clear();
    Check(newTicket is not null && !tickets.TryGetPlayback(newTicket, out _), "Camera session revokes only its tickets");
    Check(codes.Verify(rotated, out _), "Camera session changes do not revoke global code");
    cache.Save(credentials);
    using (var connection = database.OpenConnection())
    using (var command = connection.CreateCommand())
    {
        command.CommandText = "UPDATE xiaomi_camera_state SET credentials_json = 'invalid JSON' WHERE id = 1;";
        command.ExecuteNonQuery();
    }

    Check(cache.TryLoad() is null, "Invalid stored cloud session is cleared");
    await app.StopAsync();
    Console.WriteLine("PASS: configuration, module failure isolation, runtime endpoint catalog and authorization labels, trusted proxy identity, per-client rate limits, endpoint-scoped authentication and pre-authentication rate limiting, HTTP authorization, persistence, global rotation, cloud storage and ticket revocation. No full API build or camera calls.");
}
finally
{
    Environment.CurrentDirectory = oldDirectory;
    foreach (var name in names) Environment.SetEnvironmentVariable(name, saved[name]);
    SqliteConnection.ClearAllPools();
    Directory.Delete(root, recursive: true);
}

public sealed record ProbeRequest(string Value);

[JsonSerializable(typeof(ProbeRequest))]
internal partial class ProbeJsonContext : JsonSerializerContext;

[ApiController]
[EndpointModule("first")]
public sealed class MvcProbeController : ControllerBase
{
    [HttpGet("/api/first/mvc-probe")]
    [AllowAnonymous]
    [EndpointSummary("MVC probe")]
    [EndpointAccess("播放票据")]
    [XiaomiEndpoint]
    public IResult Probe() => Results.Ok("probe");

    [HttpPost("/api/first/mvc-body")]
    [Authorize]
    [EndpointSummary("MVC body probe")]
    public IResult Body([FromBody] ProbeRequest input) => Results.Ok(input.Value);
}

internal sealed class CountingAccessCodeService(ApiDatabase database) : IAccessCodeService
{
    private readonly AccessCodeService _inner = new(database);
    private int _verificationCount;
    public int VerificationCount => Volatile.Read(ref _verificationCount);
    public string? CreateIfMissing() => _inner.CreateIfMissing();
    public string Rotate() => _inner.Rotate();
    public int GetVersion() => _inner.GetVersion();
    public bool Verify(string? code, out int version)
    {
        Interlocked.Increment(ref _verificationCount);
        return _inner.Verify(code, out version);
    }
}

internal sealed class FirstProbeModule : IEndpointModule
{
    public string Name => "first";
    public string Description => "First test module";

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapGet("/api/first/probe", () => "first").WithSummary("Synthetic probe.").RequireAuthorization();
        endpoints.MapGet("/api/first/limited", () => "limited").WithSummary("Synthetic rate-limited probe.").RequireAuthorization().RequireRateLimiting("api-auth");
        endpoints.MapGet("/api/first/public", () => "public").WithSummary("Synthetic anonymous probe.").RequireAuthorization().AllowAnonymous();
        endpoints.MapGet("/api/compat/probe", () => "alias").WithSummary("Synthetic alias probe.").RequireAuthorization();
    }
}

internal sealed class SecondProbeModule : IEndpointModule
{
    public string Name => "second";
    public string Description => "Second test module";

    public void MapEndpoints(IEndpointRouteBuilder endpoints)
    {
        endpoints.MapPost("/api/second/probe", (ProbeRequest input) => input.Value).WithSummary("Synthetic echo probe.").RequireAuthorization();
        endpoints.MapGet("/api/second/media/{ticket}", () => "synthetic")
            .WithSummary("Synthetic media probe.")
            .WithMetadata(new EndpointAccessMetadata("播放票据"));
    }
}
