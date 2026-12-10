using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Host.System.Health;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(HealthResponse))]
[JsonSerializable(typeof(ReadinessResponse))]
internal partial class HealthJsonContext : JsonSerializerContext;