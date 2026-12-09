using System.Globalization;

namespace Meowv.Api.Music.Http;

internal static class MusicErrors
{
    internal static Task Write(HttpContext context, int status, string code, string message, int? retryAfter = null)
    {
        context.Response.StatusCode = status;
        context.Response.Headers.CacheControl = "no-store";
        if (retryAfter is not null) context.Response.Headers.RetryAfter = retryAfter.Value.ToString(CultureInfo.InvariantCulture);
        return ApiProblems.Create(context, status, code, message).ExecuteAsync(context);
    }
}
