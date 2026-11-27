using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static partial class StudioTrendingSources
{
    public static StudioTrendingItem[] ReadGitHub(string html)
    {
        var items = new List<StudioTrendingItem>();
        var repos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (Match article in Articles().Matches(html))
        {
            if (!RowClass().IsMatch(article.Groups["attributes"].Value)) continue;
            var body = article.Groups["body"].Value;
            var href = RepositoryLink().Match(body);
            if (!href.Success) continue;
            var repo = href.Groups["repo"].Value;
            if (!repos.Add(repo)) continue;

            items.Add(new StudioTrendingItem(
                repo,
                "https://github.com/" + repo,
                ReadText(Description().Match(body)),
                ReadText(Language().Match(body)),
                ReadCount(ReadText(Stars().Match(body))),
                ReadCount(PeriodStars().Match(ReadText(PeriodCount().Match(body)) ?? "").Groups["value"].Value)));
            if (items.Count == 30) break;
        }

        // Only the trending page's empty state should become a successful empty feed.
        if (items.Count == 0 && !html.Contains("There aren't any trending repositories", StringComparison.OrdinalIgnoreCase) &&
            !html.Contains("We don’t have any trending repositories", StringComparison.OrdinalIgnoreCase) &&
            !html.Contains("We don't have any trending repositories", StringComparison.OrdinalIgnoreCase))
            throw new HttpRequestException("GitHub returned no recognizable trending rows.");

        return items.ToArray();
    }

    public static StudioTrendingItem[] ReadWeibo(JsonElement response)
    {
        if (Property(response, "ok") is not { ValueKind: JsonValueKind.Number } ok ||
            !ok.TryGetInt32(out var result) || result != 1 ||
            Property(Property(response, "data"), "realtime") is not { ValueKind: JsonValueKind.Array } topics)
            throw new JsonException("Weibo returned no hot-search list.");

        var items = new List<StudioTrendingItem>();
        var rank = 0;
        foreach (var topic in topics.EnumerateArray())
        {
            rank++;
            var word = StringProperty(topic, "word");
            if (string.IsNullOrWhiteSpace(word)) continue;
            var heat = Property(topic, "raw_hot");
            long? count = heat.ValueKind == JsonValueKind.Number && heat.TryGetInt64(out var value) && value >= 0
                ? value
                : null;
            items.Add(new StudioTrendingItem(word, "https://s.weibo.com/weibo?q=" + Uri.EscapeDataString(word),
                Rank: rank, Heat: count, Tag: StringProperty(topic, "label_name")));
            if (items.Count == 50) break;
        }
        if (rank > 0 && items.Count == 0) throw new JsonException("Weibo hot-search rows are missing titles.");
        return items.ToArray();
    }

    public static StudioTrendingItem[] ReadBilibili(JsonElement response)
    {
        var videos = Property(Property(response, "data"), "list");
        if (ReadNonnegativeInteger(response, "code") != 0 || videos.ValueKind != JsonValueKind.Array)
            throw new JsonException("Bilibili returned no popular-video list.");

        var items = new List<StudioTrendingItem>();
        foreach (var video in videos.EnumerateArray())
        {
            var title = StringProperty(video, "title");
            var id = StringProperty(video, "bvid");
            if (string.IsNullOrWhiteSpace(title) || id is not { Length: 12 } ||
                !id.StartsWith("BV", StringComparison.Ordinal) || !id.All(char.IsAsciiLetterOrDigit))
                continue;

            var stats = Property(video, "stat");
            items.Add(new StudioTrendingItem(title, "https://www.bilibili.com/video/" + id,
                Creator: StringProperty(Property(video, "owner"), "name"),
                Views: ReadNonnegativeInteger(stats, "view"),
                Danmaku: ReadNonnegativeInteger(stats, "danmaku"),
                DurationSeconds: ReadNonnegativeInteger(video, "duration"),
                CoverUrl: ReadPublicUrl(StringProperty(video, "pic"), "hdslb.com", upgradeHttp: true)));
        }
        return CheckRows(videos, items, "Bilibili");
    }

    public static StudioTrendingItem[] ReadXiaohongshu(JsonElement response, bool primary)
    {
        var topics = Property(response, "data");
        var succeeded = primary ? ReadNonnegativeInteger(response, "code") == 200 :
            Property(response, "success").ValueKind == JsonValueKind.True;
        if (!succeeded || topics.ValueKind != JsonValueKind.Array)
            throw new JsonException("The Xiaohongshu source returned no hot topics.");

        var items = new List<StudioTrendingItem>();
        var index = 0;
        foreach (var topic in topics.EnumerateArray())
        {
            index++;
            var title = StringProperty(topic, "title");
            if (string.IsNullOrWhiteSpace(title)) continue;
            var rank = ReadNonnegativeInteger(topic, "rank");
            var url = ReadPublicUrl(StringProperty(topic, primary ? "link" : "url"), "xiaohongshu.com") ??
                "https://www.xiaohongshu.com/search_result?keyword=" + Uri.EscapeDataString(title);
            items.Add(new StudioTrendingItem(title, url,
                Rank: rank is > 0 and <= int.MaxValue ? (int)rank.GetValueOrDefault() : index,
                Tag: StringProperty(topic, "word_type"),
                Score: StringProperty(topic, primary ? "score" : "hot")));
            if (items.Count == 30) break;
        }
        return CheckRows(topics, items, "Xiaohongshu");
    }

    public static (StudioTrendingItem[] Items, string? Image) ReadBbc(Stream stream)
    {
        using var reader = XmlReader.Create(stream, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit,
            XmlResolver = null,
            MaxCharactersInDocument = 2 * 1024 * 1024
        });
        var document = XDocument.Load(reader);
        if (document.Root is not { } root || root.Name != "rss" || root.Element("channel") is not { } channel)
            throw new XmlException("BBC returned an invalid RSS feed.");

        var items = new List<StudioTrendingItem>();
        foreach (var story in channel.Elements("item"))
        {
            var title = story.Element("title")?.Value;
            var url = ReadPublicUrl(story.Element("link")?.Value, "bbc.co.uk") ??
                ReadPublicUrl(story.Element("link")?.Value, "bbc.com");
            if (string.IsNullOrWhiteSpace(title) || url is null) continue;
            items.Add(new StudioTrendingItem(title, url, Description: story.Element("description")?.Value));
        }
        if (items.Count == 0 && channel.Element("item") is not null)
            throw new XmlException("BBC RSS entries are missing valid headlines.");

        var image = channel.Element("image")?.Element("url")?.Value;
        return (items.ToArray(), ReadPublicUrl(image, "bbcimg.co.uk") ?? ReadPublicUrl(image, "bbci.co.uk"));
    }

    private static StudioTrendingItem[] CheckRows(JsonElement entries, List<StudioTrendingItem> items, string provider)
    {
        if (items.Count == 0 && entries.GetArrayLength() > 0)
            throw new JsonException($"{provider} returned no recognizable rows.");
        return items.ToArray();
    }

    private static long? ReadNonnegativeInteger(JsonElement parent, string key)
    {
        var property = Property(parent, key);
        return property.ValueKind == JsonValueKind.Number && property.TryGetInt64(out var value) && value >= 0
            ? value : null;
    }

    private static string? ReadPublicUrl(string? value, string domain, bool upgradeHttp = false)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out var url) || !url.IsDefaultPort || url.UserInfo.Length != 0 ||
            !(url.IdnHost.Equals(domain, StringComparison.OrdinalIgnoreCase) ||
                url.IdnHost.EndsWith("." + domain, StringComparison.OrdinalIgnoreCase))) return null;
        if (url.Scheme == Uri.UriSchemeHttps) return url.AbsoluteUri;
        return upgradeHttp && url.Scheme == Uri.UriSchemeHttp
            ? new UriBuilder(url) { Scheme = Uri.UriSchemeHttps, Port = -1 }.Uri.AbsoluteUri
            : null;
    }

    private static JsonElement Property(JsonElement parent, string name) =>
        parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var value) ? value : default;

    private static string? StringProperty(JsonElement parent, string name)
    {
        var value = Property(parent, name);
        return value.ValueKind == JsonValueKind.String ? value.GetString()?.Trim() : null;
    }

    private static string? ReadText(Match match) => match.Success ? TextOnly(match.Groups["value"].Value) : null;

    private static string TextOnly(string html) => Spaces().Replace(WebUtility.HtmlDecode(Tags().Replace(html, " ")), " ").Trim();

    private static long? ReadCount(string? value) =>
        long.TryParse(value, NumberStyles.AllowThousands, CultureInfo.InvariantCulture, out var count) ? count : null;

    [GeneratedRegex("""<article\b(?<attributes>[^>]*)>(?<body>.*?)</article\s*>""",
        RegexOptions.IgnoreCase | RegexOptions.Singleline, 200)]
    private static partial Regex Articles();

    [GeneratedRegex("""\bclass\s*=\s*["'][^"']*\bBox-row\b""", RegexOptions.IgnoreCase, 200)]
    private static partial Regex RowClass();

    [GeneratedRegex("""<h2\b[^>]*>\s*<a\b[^>]*\bhref\s*=\s*["']/(?<repo>[a-zA-Z0-9-]+/[a-zA-Z0-9_.-]+)["']""",
        RegexOptions.IgnoreCase, 200)]
    private static partial Regex RepositoryLink();

    [GeneratedRegex("""<p\b[^>]*>(?<value>.*?)</p\s*>""", RegexOptions.IgnoreCase | RegexOptions.Singleline, 200)]
    private static partial Regex Description();

    [GeneratedRegex("""<span\b[^>]*\bitemprop\s*=\s*["']programmingLanguage["'][^>]*>(?<value>.*?)</span\s*>""",
        RegexOptions.IgnoreCase | RegexOptions.Singleline, 200)]
    private static partial Regex Language();

    [GeneratedRegex("""<a\b[^>]*\bhref\s*=\s*["'][^"']+/stargazers["'][^>]*>(?<value>.*?)</a\s*>""",
        RegexOptions.IgnoreCase | RegexOptions.Singleline, 200)]
    private static partial Regex Stars();

    [GeneratedRegex("""(?<value>[0-9,]+)\s+stars?\s+(?:today|this\s+(?:week|month))\b""", RegexOptions.IgnoreCase, 200)]
    private static partial Regex PeriodStars();

    [GeneratedRegex("""<span\b[^>]*\bclass\s*=\s*["'][^"']*\bfloat-sm-right\b[^"']*["'][^>]*>(?<value>.*?)</span\s*>""",
        RegexOptions.IgnoreCase | RegexOptions.Singleline, 200)]
    private static partial Regex PeriodCount();

    [GeneratedRegex(@"<[^>]+>", RegexOptions.None, 200)]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+", RegexOptions.None, 200)]
    private static partial Regex Spaces();
}
