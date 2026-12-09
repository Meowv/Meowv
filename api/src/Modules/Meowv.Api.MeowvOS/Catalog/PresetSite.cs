using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Catalog;

internal sealed record PresetSite(
    string Id,
    string Title,
    string Url,
    string Icon,
    string Description,
    [property: JsonPropertyName("sort_order")]
    int SortOrder);