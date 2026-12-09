using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization.Metadata;

namespace Meowv.Api.Music.Http;

internal static class MusicRequest
{
    internal static async Task<T> ReadBody<T>(HttpContext context, JsonTypeInfo<T> type, int maxBytes = 4096)
        where T : class
    {
        if (!context.Request.HasJsonContentType() || context.Request.ContentLength > maxBytes) throw MusicException.Invalid();
        var bytes = new byte[maxBytes + 1];
        var length = await context.Request.Body.ReadAtLeastAsync(bytes, bytes.Length, false, context.RequestAborted);
        if (length > maxBytes) throw MusicException.Invalid();
        return JsonSerializer.Deserialize(bytes.AsSpan(0, length), type) ?? throw MusicException.Invalid();
    }

    internal static string? One(HttpContext context, string name)
    {
        var values = context.Request.Query[name];
        if (values.Count > 1) throw MusicException.Invalid();
        return values.Count == 0 ? null : values[0];
    }

    internal static int? Limit(HttpContext context)
    {
        var text = One(context, "limit");
        if (text is null) return null;
        return !int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var limit) ? throw MusicException.Invalid() : limit;
    }
}