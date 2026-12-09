using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Domain.Catalog;

public sealed record OSPresetCategory(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    OSPresetSite[] Sites);