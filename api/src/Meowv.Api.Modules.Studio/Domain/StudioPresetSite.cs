using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioPresetSite(
    string Id,
    string Title,
    string Url,
    string Icon,
    string Description,
    [property: JsonPropertyName("sort_order")]
    int SortOrder);