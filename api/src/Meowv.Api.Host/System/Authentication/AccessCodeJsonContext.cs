using System.Text.Json.Serialization;

namespace Meowv.Api.Host.System.Authentication;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(AccessCodeResponse))]
internal partial class AccessCodeJsonContext : JsonSerializerContext;