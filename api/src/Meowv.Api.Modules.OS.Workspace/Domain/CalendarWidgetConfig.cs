namespace Meowv.Api.Modules.OS.Workspace.Domain;

public sealed class CalendarWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Calendar;

    public string Variant { get; set; } = "month";
}