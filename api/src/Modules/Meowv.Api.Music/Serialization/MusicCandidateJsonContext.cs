using System.Text.Json.Serialization;

namespace Meowv.Api.Music.Serialization;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(MusicCandidateState))]
internal sealed partial class MusicCandidateJsonContext : JsonSerializerContext;