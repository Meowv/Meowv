using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Shared.Api.JsonContexts;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(OSApiError))]
[JsonSerializable(typeof(OSApiErrorDetail))]
[JsonSerializable(typeof(OSMessageResponse))]
internal partial class OSJsonContext : JsonSerializerContext;
