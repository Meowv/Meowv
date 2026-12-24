using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.MeowvOS.Catalog;

internal sealed class CatalogSource(MeowvOSDatabase database) : ICatalogSource
{
    private readonly Lock sync = new();
    private CatalogSnapshot? snapshot;

    public void Invalidate()
    {
        lock (sync)
        {
            snapshot = null;
        }
    }

    public CatalogSnapshot Read(bool refresh = false)
    {
        lock (sync)
        {
            if (!refresh && snapshot is not null) return snapshot;

            using var connection = database.OpenConnection();
            using var transaction = connection.BeginTransaction(true);
            using var command = connection.CreateCommand();
            command.Transaction = transaction;
            return snapshot = ReadSnapshot(command);
        }
    }

    internal static CatalogSnapshot ReadSnapshot(SqliteCommand command)
    {
        command.CommandText = """
                              SELECT category_id, id, title, url, icon, description, sort_order
                              FROM meowvos_catalog_sites ORDER BY category_id, sort_order, rowid;
                              SELECT id, name, icon, sort_order FROM meowvos_catalog_categories ORDER BY sort_order, rowid;
                              """;
        using var reader = command.ExecuteReader();
        var sites = new Dictionary<string, List<PresetSite>>();
        while (reader.Read())
        {
            var key = reader.GetString(0);
            if (!sites.TryGetValue(key, out var list)) sites[key] = list = [];
            list.Add(new PresetSite(reader.GetString(1), reader.GetString(2), reader.GetString(3),
                reader.GetString(4), reader.GetString(5), reader.GetInt32(6)));
        }

        reader.NextResult();
        var categories = new List<PresetCategory>();
        while (reader.Read())
        {
            var id = reader.GetString(0);
            categories.Add(new PresetCategory(id, reader.GetString(1), reader.GetString(2),
                reader.GetInt32(3), sites.GetValueOrDefault(id)?.ToArray() ?? []));
        }

        var data = categories.ToArray();
        var bytes = JsonSerializer.SerializeToUtf8Bytes(data, CatalogJsonContext.Default.PresetCategoryArray);
        return new CatalogSnapshot(Convert.ToHexString(SHA256.HashData(bytes)), data);
    }
}