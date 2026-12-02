using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain.Desktop;

[JsonPolymorphic(TypeDiscriminatorPropertyName = "widgetType")]
[JsonDerivedType(typeof(CalendarWidgetConfig), "calendar")]
[JsonDerivedType(typeof(WeatherWidgetConfig), "weather")]
[JsonDerivedType(typeof(CountdownWidgetConfig), "countdown")]
[JsonDerivedType(typeof(ClockWidgetConfig), "clock")]
[JsonDerivedType(typeof(StickyNoteWidgetConfig), "stickyNote")]
[JsonDerivedType(typeof(CalculatorWidgetConfig), "calculator")]
[JsonDerivedType(typeof(GithubTrendingWidgetConfig), "githubTrending")]
[JsonDerivedType(typeof(BilibiliHotWidgetConfig), "bilibiliHot")]
[JsonDerivedType(typeof(WeiboHotWidgetConfig), "weiboHot")]
public abstract class WidgetConfig
{
    [JsonIgnore] public abstract WidgetType Type { get; }
}