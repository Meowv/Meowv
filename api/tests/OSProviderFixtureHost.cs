using Meowv.Api.Modules.OS.Api;
using Meowv.Api.Modules.OS.Configuration;
using Meowv.Api.Modules.OS.Catalog.Configuration;
using Meowv.Api.Modules.OS.Identity.Configuration;
using Meowv.Api.Modules.OS.Shared.Domain;
using Meowv.Api.Modules.OS.Widgets.Configuration;
using Meowv.Api.Modules.OS.Workspace.Configuration;
using Meowv.Api.Platform.Hosting;
using Meowv.Api.Platform.Security;
using Meowv.Api.SharedKernel;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddApiServices(builder.Configuration);
builder.Services.AddOSModule(builder.Configuration);
var clock = new OSProviderTestClock();
builder.Services.AddSingleton<IOSClock>(clock);
builder.Services.AddApiControllers(
    typeof(OSModule).Assembly,
    typeof(IdentityRegistration).Assembly,
    typeof(WorkspaceRegistration).Assembly,
    typeof(CatalogRegistration).Assembly,
    typeof(WidgetsRegistration).Assembly);
var upstream = new OSProviderFixtureState();
foreach (var name in new[] { "os-weather", "os-trending", "os-favicon", "os-favicon-discovery" })
    builder.Services.AddHttpClient(name).ConfigurePrimaryHttpMessageHandler(() => new OSProviderFixture(upstream));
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

internal sealed class OSProviderTestClock : IOSClock
{
    public TimeSpan Offset { get; set; }
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow + Offset;
}
