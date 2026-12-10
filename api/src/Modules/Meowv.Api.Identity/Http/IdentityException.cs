namespace Meowv.Api.Identity.Http;

internal sealed class IdentityException(int statusCode, string message, string? code = null) : Exception(message)
{
    public int StatusCode { get; } = statusCode;

    public string? Code { get; } = code;
}
