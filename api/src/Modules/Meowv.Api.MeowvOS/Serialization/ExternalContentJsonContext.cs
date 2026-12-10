using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(WeatherResponse))]
[JsonSerializable(typeof(WeatherLocationResponse))]
[JsonSerializable(typeof(WeatherLocationsResponse))]
[JsonSerializable(typeof(WeatherHourlyResponse))]
[JsonSerializable(typeof(WeatherDailyResponse))]
[JsonSerializable(typeof(WeatherAirQualityResponse))]
[JsonSerializable(typeof(TrendingResponse))]
[JsonSerializable(typeof(BingDailyResponse))]
internal partial class ExternalContentJsonContext : JsonSerializerContext;