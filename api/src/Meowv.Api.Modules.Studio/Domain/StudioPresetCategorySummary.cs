using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioPresetCategorySummary(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    [property: JsonPropertyName("site_count")]
    int SiteCount);