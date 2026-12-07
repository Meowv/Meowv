namespace Meowv.Api.Modules.Studio.Domain.Desktop;

public sealed class CalendarWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Calendar;

    public string Variant { get; set; } = "month";
}