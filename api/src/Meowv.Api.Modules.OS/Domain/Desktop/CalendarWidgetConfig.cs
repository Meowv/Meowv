namespace Meowv.Api.Modules.OS.Domain.Desktop;

public sealed class CalendarWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Calendar;

    public string Variant { get; set; } = "month";
}