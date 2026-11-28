using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioPresetCategory(
    string Id,
    string Name,
    string Icon,
    [property: JsonPropertyName("sort_order")]
    int SortOrder,
    StudioPresetSite[] Sites);