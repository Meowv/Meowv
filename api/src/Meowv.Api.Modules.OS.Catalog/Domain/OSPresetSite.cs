using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Catalog.Domain;

public sealed record OSPresetSite(
    string Id,
    string Title,
    string Url,
    string Icon,
    string Description,
    [property: JsonPropertyName("sort_order")]
    int SortOrder);