using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.MeowvOS.Catalog;

internal static class CatalogSeed
{
    public static void ImportOnce(SqliteConnection connection, ApiPaths paths)
    {
        using var transaction = connection.BeginTransaction(deferred: false);
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        // Create and seed atomically. Both tables remain present even after the last category is deleted.
        command.CommandText = """
                              SELECT count(*) FROM sqlite_schema WHERE type='table'
                                  AND name IN ('meowvos_catalog_categories', 'meowvos_catalog_sites')
                              """;
        var existing = (long)command.ExecuteScalar()!;
        if (existing == 2) return;
        if (existing != 0) throw new InvalidOperationException("预设收藏夹表不完整，请检查数据库。");

        command.CommandText = MeowvOSSchema.CatalogDdl;
        command.ExecuteNonQuery();
        var categories = Parse(ReadSeed(paths.Resolve("data/meowvos/preset-catalog.json")));
        using var siteCommand = connection.CreateCommand();
        siteCommand.Transaction = transaction;
        siteCommand.CommandText = CatalogStore.InsertSite;
        var now = DateTimeOffset.UtcNow.ToString("O");
        command.CommandText = CatalogStore.InsertCategory;
        foreach (var category in categories)
        {
            CatalogStore.BindCategory(command, category.Id, category.Name, category.Icon, category.SortOrder);
            command.ExecuteNonQuery();
            foreach (var site in category.Sites)
            {
                CatalogStore.BindSite(siteCommand, category.Id, site, now);
                siteCommand.ExecuteNonQuery();
            }
        }

        transaction.Commit();
    }

    private static byte[] ReadSeed(string path)
    {
        try
        {
            using var stream = File.OpenRead(path);
            if (stream.Length > 32 * 1024 * 1024) throw new JsonException("MeowvOS catalog is too large.");
            var bytes = new byte[stream.Length];
            stream.ReadExactly(bytes);
            return bytes;
        }
        catch (Exception error) when (error is FileNotFoundException or DirectoryNotFoundException)
        {
            return LoadSeed();
        }
    }

    private static byte[] LoadSeed()
    {
        using var stream = typeof(CatalogSeed).Assembly.GetManifestResourceStream(
                               "Meowv.Api.MeowvOS.Catalog.preset-catalog.json")
                           ?? throw new InvalidOperationException("MeowvOS 目录资源缺失。");
        using var bytes = new MemoryStream();
        stream.CopyTo(bytes);
        return bytes.ToArray();
    }

    private static PresetCategory[] Parse(byte[] bytes)
    {
        using var document = JsonDocument.Parse(bytes);
        if (document.RootElement.ValueKind != JsonValueKind.Array)
            throw new JsonException("MeowvOS catalog must be an array.");
        var categories = document.RootElement.Deserialize(CatalogJsonContext.Default.PresetCategoryArray);
        if (categories is null) throw new JsonException("MeowvOS catalog categories are required.");
        var categoryIds = new HashSet<Guid>();
        var siteIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var category in categories)
        {
            if (category is null || !Guid.TryParse(category.Id, out var id) || !categoryIds.Add(id) ||
                string.IsNullOrWhiteSpace(category.Name) || category.Icon is "")
                throw new JsonException("MeowvOS catalog category is invalid or duplicated.");
            foreach (var site in category.Sites)
                if (string.IsNullOrWhiteSpace(site.Id) || !siteIds.Add(site.Id) ||
                    string.IsNullOrWhiteSpace(site.Title) || !LinkUrlPolicy.IsAllowed(site.Url))
                    throw new JsonException("MeowvOS catalog site is invalid or duplicated.");
        }

        return
        [
            .. categories.OrderBy(category => category.SortOrder)
                .Select(category => category with
                {
                    Id = Guid.Parse(category.Id).ToString("D"),
                    Sites = category.Sites.OrderBy(site => site.SortOrder).ToArray()
                })
        ];
    }
}