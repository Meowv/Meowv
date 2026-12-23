using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(LayoutWriteRequest))]
[JsonSerializable(typeof(UpdatePreferencesRequest))]
[JsonSerializable(typeof(PreferencesResponse))]
[JsonSerializable(typeof(LayoutEnvelope))]
[JsonSerializable(typeof(DesktopLayout))]
[JsonSerializable(typeof(DesktopItem))]
[JsonSerializable(typeof(WidgetConfig))]
[JsonSerializable(typeof(CalendarWidgetConfig))]
[JsonSerializable(typeof(WeatherWidgetConfig))]
[JsonSerializable(typeof(WeatherDetailsWidgetConfig))]
[JsonSerializable(typeof(WeatherDailyWidgetConfig))]
[JsonSerializable(typeof(CountdownWidgetConfig))]
[JsonSerializable(typeof(ClockWidgetConfig))]
[JsonSerializable(typeof(StickyNoteWidgetConfig))]
[JsonSerializable(typeof(CalculatorWidgetConfig))]
[JsonSerializable(typeof(WeiboHotWidgetConfig))]
[JsonSerializable(typeof(CameraWidgetConfig))]
[JsonSerializable(typeof(BooksContinueWidgetConfig))]
[JsonSerializable(typeof(PoetryWidgetConfig))]
[JsonSerializable(typeof(WoodenFishWidgetConfig))]
[JsonSerializable(typeof(RadioWidgetConfig))]
[JsonSerializable(typeof(MusicWidgetConfig))]
[JsonSerializable(typeof(Dictionary<string, JsonElement>))]
[JsonSerializable(typeof(MeowvOSStatsResponse))]
internal partial class WorkspaceJsonContext : JsonSerializerContext;