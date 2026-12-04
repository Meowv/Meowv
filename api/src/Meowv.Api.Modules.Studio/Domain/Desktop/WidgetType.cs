using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain.Desktop;

[JsonConverter(typeof(StudioEnumConverter<WidgetType>))]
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