
namespace Meowv.Api.Modules.OS.Shared.Infrastructure;

public sealed class OSApiException(int statusCode, string message, string? code = null, List<OSApiErrorDetail>? details = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;

    public string? Code { get; } = code;

    public List<OSApiErrorDetail>? Details { get; } = details;
}