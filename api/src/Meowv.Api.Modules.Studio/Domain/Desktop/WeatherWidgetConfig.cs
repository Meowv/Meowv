namespace Meowv.Api.Modules.Studio.Domain.Desktop;

public class WeatherWidgetConfig : WidgetConfig
{
    public override WidgetType Type => WidgetType.Weather;

    public string? City { get; set; }

    public string? Unit { get; set; }

    public string? LocationMode { get; set; }

    public WeatherLocationOption? Location { get; set; }
}