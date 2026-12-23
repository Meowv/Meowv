using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Workspace.Models;

[JsonPolymorphic(TypeDiscriminatorPropertyName = "widgetType")]
[JsonDerivedType(typeof(CalendarWidgetConfig), "calendar")]
[JsonDerivedType(typeof(WeatherWidgetConfig), "weather")]
[JsonDerivedType(typeof(WeatherDetailsWidgetConfig), "weatherDetails")]
[JsonDerivedType(typeof(WeatherDailyWidgetConfig), "weatherDaily")]
[JsonDerivedType(typeof(CountdownWidgetConfig), "countdown")]
[JsonDerivedType(typeof(ClockWidgetConfig), "clock")]
[JsonDerivedType(typeof(StickyNoteWidgetConfig), "stickyNote")]
[JsonDerivedType(typeof(CalculatorWidgetConfig), "calculator")]
[JsonDerivedType(typeof(WeiboHotWidgetConfig), "weiboHot")]
[JsonDerivedType(typeof(RadioWidgetConfig), "radio")]
[JsonDerivedType(typeof(MusicWidgetConfig), "music")]
[JsonDerivedType(typeof(CameraWidgetConfig), "camera")]
[JsonDerivedType(typeof(BooksContinueWidgetConfig), "booksContinue")]
[JsonDerivedType(typeof(PoetryWidgetConfig), "poetry")]
[JsonDerivedType(typeof(WoodenFishWidgetConfig), "woodenFish")]
internal abstract class WidgetConfig
{
    [JsonIgnore] public abstract WidgetType Type { get; }
}