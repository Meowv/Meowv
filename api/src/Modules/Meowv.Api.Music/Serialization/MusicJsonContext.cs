using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Serialization;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(MusicHealth))]
[JsonSerializable(typeof(MusicProviders))]
[JsonSerializable(typeof(MusicSearchPage))]
[JsonSerializable(typeof(MusicRecommendationPage))]
[JsonSerializable(typeof(MusicResolveRequest))]
[JsonSerializable(typeof(MusicResolvedTrack))]
[JsonSerializable(typeof(MusicAccess))]
[JsonSerializable(typeof(MusicLyrics))]
[JsonSerializable(typeof(string))]
[JsonSerializable(typeof(string[]))]
internal partial class MusicJsonContext : JsonSerializerContext;