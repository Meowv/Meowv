using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Domain;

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