using System.Text.Json.Serialization;

namespace Meowv.Api.ControlPlane.Auth.Api;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(AccessCodeResponse))]
internal partial class AccessCodeJsonContext : JsonSerializerContext;