namespace Meowv.Api.MeowvOS.Http;

internal sealed class MeowvOSException(int statusCode, string message, string? code = null, ApiProblemDetail[]? details = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;

    public string? Code { get; } = code;

    public ApiProblemDetail[]? Details { get; } = details;
}