using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(PresetCategory[]))]
[JsonSerializable(typeof(PresetCategoriesResponse))]
[JsonSerializable(typeof(PresetSitesResponse))]
[JsonSerializable(typeof(PresetSearchResponse))]
internal partial class CatalogJsonContext : JsonSerializerContext;