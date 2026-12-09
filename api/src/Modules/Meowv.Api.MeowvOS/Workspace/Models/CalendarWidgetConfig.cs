namespace Meowv.Api.MeowvOS.Workspace.Models;

internal sealed class CalendarWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Calendar;

    public string Variant { get; set; } = "month";
}