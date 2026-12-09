using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Catalog.Domain;

public sealed record OSPresetCategory(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    OSPresetSite[] Sites);