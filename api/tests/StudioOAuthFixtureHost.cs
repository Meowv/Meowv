using System.Net;
using System.Text;
using Meowv.Api.Modules.Studio.Api;
using Meowv.Api.Modules.Studio.Configuration;
using Meowv.Api.Modules.Studio.Domain;
using Meowv.Api.Platform.Hosting;
using Meowv.Api.Platform.Security;
using Meowv.Api.SharedKernel;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddApiServices(builder.Configuration);
builder.Services.AddStudioModule(builder.Configuration);
var clock = new OAuthTestClock();
builder.Services.AddSingleton<IStudioClock>(clock);
builder.Services.AddApiControllers(typeof(StudioModule).Assembly);
// Test process only. The production OAuth adapters still create and parse their normal HTTP requests.
builder.Services.AddHttpClient("studio-oauth").ConfigurePrimaryHttpMessageHandler(() => new OAuthHttpFixture());
var upstream = new StudioProviderFixtureState();
foreach (var name in new[] { "studio-weather", "studio-trending", "studio-favicon", "studio-favicon-discovery" })
    builder.Services.AddHttpClient(name).ConfigurePrimaryHttpMessageHandler(() => new StudioProviderFixture(upstream));
var app = builder.Build();
app.UseForwardedHeaders();
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
foreach (var module in app.Services.GetRequiredService<IEnumerable<IEndpointModule>>())
    module.ConfigureMiddleware(app);
app.MapGet("/fixture-ready", () => "ready").AllowAnonymous();
app.MapPost("/fixture-expire", () => { clock.Offset = TimeSpan.FromMinutes(11); }).AllowAnonymous();
app.MapPost("/fixture-provider-outage", () => { clock.Offset = TimeSpan.FromHours(2); upstream.Offline = true; }).AllowAnonymous();
app.MapPost("/fixture-provider-recover", () => { upstream.Offline = false; }).AllowAnonymous();
app.MapApiControllers();
app.Run();

internal sealed class OAuthTestClock : IStudioClock
{
    public TimeSpan Offset { get; set; }
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow + Offset;
}

internal sealed class OAuthHttpFixture : HttpMessageHandler
{
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var url = request.RequestUri!;
        string? body;
        if (request.Method == HttpMethod.Post)
        {
            var form = await request.Content!.ReadAsStringAsync(cancellationToken);
            var isNewGoogle = form.Contains("code=fixture-google-new", StringComparison.Ordinal);
            if ((!form.Contains("code=fixture-code", StringComparison.Ordinal) && !isNewGoogle) ||
                !form.Contains("code_verifier=", StringComparison.Ordinal) ||
                !form.Contains("client_secret=fixture-secret", StringComparison.Ordinal))
                return Reply(HttpStatusCode.BadRequest, "{}");
            body = url.Host switch
            {
                "github.com" when url.AbsolutePath == "/login/oauth/access_token" => """{"access_token":"github-fixture"}""",
                "oauth2.googleapis.com" when url.AbsolutePath == "/token" => isNewGoogle
                    ? """{"access_token":"google-new-fixture"}""" : """{"access_token":"google-fixture"}""",
                _ => null
            };
        }
        else
        {
            body = (url.Host, url.AbsolutePath, request.Headers.Authorization?.Parameter) switch
            {
                ("api.github.com", "/user", "github-fixture") => """{"id":424242}""",
                ("api.github.com", "/user/emails", "github-fixture") => """[{"primary":true,"verified":true,"email":"shared@fixture.test"}]""",
                ("openidconnect.googleapis.com", "/v1/userinfo", "google-fixture") => """{"sub":"google-id","email":"shared@fixture.test","email_verified":true}""",
                ("openidconnect.googleapis.com", "/v1/userinfo", "google-new-fixture") => """{"sub":"new-id","email":"new@fixture.test","email_verified":true}""",
                _ => null
            };
        }
        return body is null ? Reply(HttpStatusCode.NotFound, "{}") : Reply(HttpStatusCode.OK, body);
    }

    private static HttpResponseMessage Reply(HttpStatusCode status, string body) =>
        new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
}
