using System.Text.Json;

namespace Meowv.Api.Infrastructure.Http;

public sealed record ApiProblemDetails(
    string Type,
    string Title,
    int Status,
    string Code,
    string TraceId,
    ApiProblemDetail[]? Errors = null,
    JsonElement? Current = null);