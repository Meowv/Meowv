using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Infrastructure.Http;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(ApiProblemDetails))]
[JsonSerializable(typeof(ModuleDescriptor))]
[JsonSerializable(typeof(ModuleDescriptor[]))]
[JsonSerializable(typeof(EndpointDescriptor[]))]
public sealed partial class ApiJsonContext : JsonSerializerContext;