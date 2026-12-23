namespace Meowv.Api.Camera;

internal sealed class XiaomiModuleOptions
{
    internal const string SectionName = "Modules:Camera";

    public bool Enabled { get; set; } = true;
    public string? SessionKey { get; set; }
    public int MaxConcurrentStreams { get; set; } = 2;
    public XiaomiMediaOptions Media { get; set; } = new();

    internal static bool IsDisabled(IConfiguration configuration)
    {
        return bool.TryParse(configuration[$"{SectionName}:Enabled"], out var enabled) && !enabled;
    }
}