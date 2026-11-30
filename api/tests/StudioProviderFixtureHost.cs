using Meowv.Api.Modules.Studio.Api;
using Meowv.Api.Modules.Studio.Configuration;
using Meowv.Api.Modules.Studio.Domain;
using Meowv.Api.Platform.Hosting;
using Meowv.Api.Platform.Security;
using Meowv.Api.SharedKernel;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddApiServices(builder.Configuration);
builder.Services.AddStudioModule(builder.Configuration);
var clock = new StudioProviderTestClock();
builder.Services.AddSingleton<IStudioClock>(clock);
builder.Services.AddApiControllers(typeof(StudioModule).Assembly);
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
app.MapPost("/fixture-provider-outage", () => { clock.Offset = TimeSpan.FromHours(2); upstream.Offline = true; }).AllowAnonymous();
app.MapPost("/fixture-provider-recover", () => { upstream.Offline = false; }).AllowAnonymous();
app.MapApiControllers();
app.Run();

internal sealed class StudioProviderTestClock : IStudioClock
{
    public TimeSpan Offset { get; set; }
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow + Offset;
}
