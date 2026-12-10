using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Serialization;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(MusicChartEntry[]))]
[JsonSerializable(typeof(MusicDailyPage))]
internal partial class MusicChartJsonContext : JsonSerializerContext;