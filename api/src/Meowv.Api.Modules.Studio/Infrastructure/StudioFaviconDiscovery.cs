using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static partial class StudioFaviconDiscovery
{
    public const int MaxDocumentBytes = 64 * 1024;
    private const int MaxCandidates = 4;
    private static readonly char[] HtmlSpace = [' ', '\t', '\r', '\n', '\f'];

    public static (Uri[] Icons, Uri? Manifest) ReadPage(byte[] bytes, Uri page)
    {
        var html = Encoding.UTF8.GetString(bytes);
        var baseUri = page;
        var baseSeen = false;
        var icons = new List<Uri>();
        Uri? manifest = null;

        foreach (Match tag in HeadTags().Matches(html))
        {
            if (tag.Groups["end"].Success) break;
            if (!tag.Groups["name"].Success) continue;

            var attributes = Attributes().Matches(tag.Groups["attributes"].Value);
            var href = Attribute(attributes, "href");
            if (href is null) continue;
            if (tag.Groups["name"].Value.Equals("base", StringComparison.OrdinalIgnoreCase))
            {
                if (!baseSeen && Uri.TryCreate(page, href, out var declaredBase))
                {
                    baseUri = declaredBase;
                    baseSeen = true;
                }

                continue;
            }

            if (!Uri.TryCreate(baseUri, href, out var target) || !StudioFaviconNetwork.Allows(target)) continue;
            var rel = Attribute(attributes, "rel")?.Split(HtmlSpace, StringSplitOptions.RemoveEmptyEntries) ?? [];
            if (rel.Contains("manifest", StringComparer.OrdinalIgnoreCase)) manifest ??= target;
            if (icons.Count < MaxCandidates && rel.Any(IsIconRelation) && !icons.Contains(target))
                icons.Add(target);
        }

        return (icons.ToArray(), manifest);
    }

    public static Uri[] ReadManifest(byte[] bytes, Uri manifest)
    {
        try
        {
            ReadOnlyMemory<byte> json = bytes;
            if (json.Span.StartsWith("\uFEFF"u8)) json = json[3..];
            using var document = JsonDocument.Parse(json);
            if (document.RootElement.ValueKind != JsonValueKind.Object ||
                !document.RootElement.TryGetProperty("icons", out var icons) ||
                icons.ValueKind != JsonValueKind.Array) return [];

            var candidates = new List<Uri>();
            foreach (var icon in icons.EnumerateArray())
            {
                if (icon.ValueKind != JsonValueKind.Object || !icon.TryGetProperty("src", out var src) ||
                    src.ValueKind != JsonValueKind.String || !Uri.TryCreate(manifest, src.GetString(), out var uri) ||
                    !StudioFaviconNetwork.Allows(uri) || candidates.Contains(uri)) continue;
                candidates.Add(uri);
                if (candidates.Count == MaxCandidates) break;
            }

            return candidates.ToArray();
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static bool IsIconRelation(string rel)
    {
        return rel.Equals("icon", StringComparison.OrdinalIgnoreCase) ||
               rel.Equals("apple-touch-icon", StringComparison.OrdinalIgnoreCase) ||
               rel.Equals("apple-touch-icon-precomposed", StringComparison.OrdinalIgnoreCase);
    }

    private static string? Attribute(MatchCollection attributes, string name)
    {
        foreach (Match attribute in attributes)
        {
            if (!attribute.Groups["name"].Value.Equals(name, StringComparison.OrdinalIgnoreCase)) continue;
            return WebUtility.HtmlDecode(attribute.Groups["value"].Value).Trim();
        }

        return null;
    }

    [GeneratedRegex("""<!--[\s\S]*?(?:-->|\z)|<(script|style|template)(?=[\s/>])[^>]*>[\s\S]*?(?:</\1\s*>|\z)|(?<end></head\s*>|<body(?=[\s/>]))|<(?<name>link|base)(?=[\s/>])(?<attributes>(?:"[^"]*"|'[^']*'|[^"'<>])*)>""",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, 100)]
    private static partial Regex HeadTags();

    [GeneratedRegex("""(?<name>[^\s=/<>"']+)(?:\s*=\s*(?:"(?<value>[^"]*)"|'(?<value>[^']*)'|(?<value>[^\s>]+)))?""",
        RegexOptions.CultureInvariant, 100)]
    private static partial Regex Attributes();
}