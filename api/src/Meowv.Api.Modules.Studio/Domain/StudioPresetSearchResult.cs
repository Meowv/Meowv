using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioPresetSearchResult(
    string Id,
    string Title,
    string Url,
    string Icon,
    string Description,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    [property: JsonPropertyName("category_id")]
    string CategoryId,
    [property: JsonPropertyName("category_name")]
    string CategoryName,
    [property: JsonPropertyName("category_icon")]
    string CategoryIcon);