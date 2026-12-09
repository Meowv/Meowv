namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class ClockWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Clock;

    public string? Timezone { get; set; }
}