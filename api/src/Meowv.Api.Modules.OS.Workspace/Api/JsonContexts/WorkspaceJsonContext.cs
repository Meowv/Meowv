using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Workspace.Api.JsonContexts;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(OSLayoutWriteRequest))]
[JsonSerializable(typeof(OSLayoutConflictResponse))]
[JsonSerializable(typeof(OSPreferencesConflictResponse))]
[JsonSerializable(typeof(OSPreferencesResponse))]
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
[JsonSerializable(typeof(Dictionary<string, JsonElement>))]
internal partial class WorkspaceJsonContext : JsonSerializerContext;
