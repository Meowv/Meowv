using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Catalog.Api.JsonContexts;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(OSCatalogDocument))]
[JsonSerializable(typeof(OSPresetCategory[]))]
[JsonSerializable(typeof(OSPresetCategoriesResponse))]
[JsonSerializable(typeof(OSPresetSitesResponse))]
[JsonSerializable(typeof(OSPresetSearchResponse))]
internal partial class CatalogJsonContext : JsonSerializerContext;
