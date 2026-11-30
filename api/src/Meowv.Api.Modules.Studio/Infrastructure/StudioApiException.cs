namespace Meowv.Api.Modules.Studio.Infrastructure;

public sealed class StudioApiException(int statusCode, string message, string? code = null, List<StudioApiErrorDetail>? details = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;

    public string? Code { get; } = code;

    public List<StudioApiErrorDetail>? Details { get; } = details;
}