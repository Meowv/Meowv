using System.Net.Http.Headers;
using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioOAuthHttp
{
    public const string ClientName = "studio-oauth";

    public static string Query(string endpoint, params (string Key, string Value)[] values) =>
        endpoint + "?" + string.Join('&', values.Select(pair => pair.Key + "=" + Uri.EscapeDataString(pair.Value)));

    public static async Task<JsonDocument> PostAsync(HttpClient client, string endpoint,
        Dictionary<string, string> form, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, endpoint) { Content = new FormUrlEncodedContent(form) };
        return await ReadAsync(client, request, cancellationToken);
    }

    public static async Task<JsonDocument> GetAsync(HttpClient client, string endpoint, string access, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, endpoint);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access);
        return await ReadAsync(client, request, cancellationToken);
    }

    private static async Task<JsonDocument> ReadAsync(HttpClient client, HttpRequestMessage request, CancellationToken cancellationToken)
    {
        using var response = await client.SendAsync(request, cancellationToken);
        response.EnsureSuccessStatusCode();
        return JsonDocument.Parse(await response.Content.ReadAsByteArrayAsync(cancellationToken));
    }

    public static string Required(JsonElement json, string name) =>
        json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String && value.GetString() is { Length: > 0 } text
            ? text
            : throw new JsonException("The provider did not return a required field.");

    public static bool IsTrue(JsonElement json, string name) =>
        json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;
}
