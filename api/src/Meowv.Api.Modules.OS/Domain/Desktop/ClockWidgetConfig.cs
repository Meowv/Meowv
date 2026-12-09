namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed class ClockWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Clock;

    public string? Timezone { get; set; }
}