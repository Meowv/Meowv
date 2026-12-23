using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonConverter(typeof(WireEnumConverter<WidgetType>))]
internal enum WidgetType
{
    Calendar,
    Weather,
    Countdown,
    Clock,
    StickyNote,
    Calculator,
    WeiboHot,
    WeatherDetails,
    WeatherDaily,
    Radio,
    Music,
    BooksContinue,
    Poetry,
    WoodenFish,
    Camera
}