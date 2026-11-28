using System.Text.RegularExpressions;

namespace Meowv.Api.Modules.Studio.Application;

public sealed partial class StudioCatalogService(IStudioCatalogSource source)
{
    public StudioPresetCategorySummary[] ListCategories()
    {
        return [.. source.GetCategories().Select(category => new StudioPresetCategorySummary(category.Id, category.Name, category.Icon, category.SortOrder, category.Sites.Length))];
    }

    public StudioPresetSite[]? ListSites(string categoryId)
    {
        return source.GetCategories().FirstOrDefault(category => string.Equals(category.Id, categoryId, StringComparison.OrdinalIgnoreCase))?.Sites;
    }

    public StudioPresetSearchResult[] Search(string query, int limit)
    {
        var text = query.Trim();
        if (text.Length == 0) return [];

        var queryTrigrams = Trigrams(text);
        // Match the reference's title/url/description substring filter and its
        // greatest title/description pg_trgm similarity ranking.
        return
        [
            .. source.GetCategories().SelectMany(category => category.Sites.Select(site => (category, site)))
                .Where(row => Contains(row.site.Title, text) || Contains(row.site.Url, text) || Contains(row.site.Description, text))
                .OrderByDescending(row => Math.Max(
                    Similarity(Trigrams(row.site.Title), queryTrigrams),
                    Similarity(Trigrams(row.site.Description), queryTrigrams)))
                .ThenBy(row => row.site.SortOrder)
                .ThenBy(row => row.site.Id, StringComparer.Ordinal)
                .Take(limit is > 0 and <= 100 ? limit : 50)
                .Select(row => new StudioPresetSearchResult(
                    row.site.Id, row.site.Title, row.site.Url, row.site.Icon, row.site.Description,
                    row.site.SortOrder, row.category.Id, row.category.Name, row.category.Icon))
        ];
    }

    private static bool Contains(string value, string query)
    {
        return value.Contains(query, StringComparison.OrdinalIgnoreCase);
    }

    private static HashSet<string> Trigrams(string value)
    {
        var result = new HashSet<string>(StringComparer.Ordinal);
        foreach (Match match in Words().Matches(value.ToLowerInvariant()))
        {
            var word = ("  " + match.Value + " ").EnumerateRunes().ToArray();
            for (var index = 0; index < word.Length - 2; index++)
                result.Add(string.Concat(word[index].ToString(), word[index + 1].ToString(), word[index + 2].ToString()));
        }

        return result;
    }

    private static double Similarity(HashSet<string> left, HashSet<string> right)
    {
        if (left.Count == 0 || right.Count == 0) return 0;
        var intersection = left.Count(right.Contains);
        return (double)intersection / (left.Count + right.Count - intersection);
    }

    [GeneratedRegex(@"[\p{L}\p{N}]+", RegexOptions.CultureInvariant)]
    private static partial Regex Words();
}