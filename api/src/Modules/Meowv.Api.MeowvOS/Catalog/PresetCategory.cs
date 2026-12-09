using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Catalog;

internal sealed record PresetCategory(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    PresetSite[] Sites);