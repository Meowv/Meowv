using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Widgets.Api.JsonContexts;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(OSWeatherResponse))]
[JsonSerializable(typeof(OSWeatherLocationResponse))]
[JsonSerializable(typeof(OSWeatherLocationsResponse))]
[JsonSerializable(typeof(OSWeatherHourlyResponse))]
[JsonSerializable(typeof(OSWeatherDailyResponse))]
[JsonSerializable(typeof(OSWeatherAirQualityResponse))]
[JsonSerializable(typeof(OSTrendingResponse))]
[JsonSerializable(typeof(OSBingDailyResponse))]
internal partial class WidgetsJsonContext : JsonSerializerContext;
