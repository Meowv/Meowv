using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Domain.Desktop;

[JsonConverter(typeof(OSEnumConverter<WidgetType>))]
public enum WidgetType
{
    Calendar,
    Weather,
    Countdown,
    Clock,
    StickyNote,
    Calculator,
    WeiboHot,
    WeatherDetails,
    WeatherDaily
}