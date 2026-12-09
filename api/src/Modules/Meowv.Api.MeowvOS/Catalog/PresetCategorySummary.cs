using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Catalog;

internal sealed record PresetCategorySummary(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    [property: JsonPropertyName("site_count")]
    int SiteCount);