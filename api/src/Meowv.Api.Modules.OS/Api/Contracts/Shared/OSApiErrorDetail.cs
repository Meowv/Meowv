using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Api.Contracts.Shared;

public sealed class OSApiErrorDetail
{
    public OSApiErrorDetail()
    {
    }

    public OSApiErrorDetail(string field, string message)
    {
        Field = field;
        Message = message;
    }

    [JsonPropertyName("field")] public string Field { get; set; } = string.Empty;

    [JsonPropertyName("message")] public string Message { get; set; } = string.Empty;
}