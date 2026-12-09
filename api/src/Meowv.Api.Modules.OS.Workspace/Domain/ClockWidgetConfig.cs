namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class ClockWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Clock;

    public string? Timezone { get; set; }
}