using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Catalog.Domain;

public sealed record OSPresetCategorySummary(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    [property: JsonPropertyName("site_count")]
    int SiteCount);