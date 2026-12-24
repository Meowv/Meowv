using Microsoft.Data.Sqlite;

namespace Meowv.Api.MeowvOS.Catalog;

internal sealed class CatalogStore(MeowvOSDatabase database, ICatalogSource source)
{
    internal const string InsertCategory = "INSERT INTO meowvos_catalog_categories(id, name, icon, sort_order) VALUES($id, $name, $icon, $sort)";

    internal const string InsertSite = """
                                       INSERT INTO meowvos_catalog_sites(id, category_id, title, url, icon, description, sort_order, created_at, updated_at)
                                       VALUES($id, $category, $title, $url, $icon, $description, $sort, $now, $now)
                                       """;

    internal static void BindCategory(SqliteCommand command, string id, string name, string? icon, int sort)
    {
        command.Parameters.Clear();
        command.Parameters.AddWithValue("$id", id);
        command.Parameters.AddWithValue("$name", name);
        command.Parameters.AddWithValue("$icon", icon ?? "");
        command.Parameters.AddWithValue("$sort", sort);
    }

    internal static void BindSite(SqliteCommand command, string categoryId, PresetSite site, string now)
    {
        command.Parameters.Clear();
        command.Parameters.AddWithValue("$id", site.Id);
        command.Parameters.AddWithValue("$category", categoryId);
        command.Parameters.AddWithValue("$title", site.Title);
        command.Parameters.AddWithValue("$url", site.Url);
        command.Parameters.AddWithValue("$icon", site.Icon);
        command.Parameters.AddWithValue("$description", site.Description);
        command.Parameters.AddWithValue("$sort", site.SortOrder);
        command.Parameters.AddWithValue("$now", now);
    }

    public void SaveCategory(SaveCategoryRequest input)
    {
        if (string.IsNullOrWhiteSpace(input.Name) || input.Name.Length > DesktopLimits.MaxTitleLength ||
            string.IsNullOrWhiteSpace(input.Icon) || input.Icon.Length > 128)
            throw new MeowvOSException(400, "请填写分类名称和图标名称。", ErrorCodes.Validation);

        Write(input.Revision, command =>
        {
            BindCategory(command, input.Id ?? Guid.NewGuid().ToString(), input.Name.Trim(), input.Icon.Trim(), input.SortOrder);
            command.CommandText = input.Id is null ? InsertCategory : "UPDATE meowvos_catalog_categories SET name=$name, icon=$icon, sort_order=$sort WHERE id=$id";
        });
    }

    public void SaveSite(SaveSiteRequest input)
    {
        var url = input.Url.Trim();
        if (string.IsNullOrWhiteSpace(input.Title) || input.Title.Length > DesktopLimits.MaxTitleLength ||
            string.IsNullOrWhiteSpace(input.CategoryId) || input.Icon?.Length > DesktopLimits.MaxIconLength ||
            input.Description?.Length > 4096 || string.IsNullOrEmpty(url) || url.Length > DesktopLimits.MaxUrlLength ||
            !LinkUrlPolicy.IsAllowed(url))
            throw new MeowvOSException(400, "请检查分类、标题、HTTP(S) 网址和字段长度。", ErrorCodes.Validation);

        var site = new PresetSite(input.Id ?? Guid.NewGuid().ToString(), input.Title.Trim(), url,
            input.Icon?.Trim() ?? "", input.Description?.Trim() ?? "", input.SortOrder);
        Write(input.Revision, command =>
        {
            BindSite(command, input.CategoryId, site, DateTimeOffset.UtcNow.ToString("O"));
            command.CommandText = "SELECT 1 FROM meowvos_catalog_categories WHERE id=$category";
            if (command.ExecuteScalar() is null)
                throw new MeowvOSException(400, "目标分类不存在。", ErrorCodes.Validation);

            // Preserve legacy duplicates on import, but prevent new ones under the write lock.
            command.CommandText = "SELECT 1 FROM meowvos_catalog_sites WHERE url=$url AND id<>$id";
            if (command.ExecuteScalar() is not null)
                throw new MeowvOSException(409, "该网址已存在。", ErrorCodes.Conflict);

            command.CommandText = input.Id is null
                ? InsertSite
                : """
                  UPDATE meowvos_catalog_sites SET category_id=$category, title=$title, url=$url,
                      icon=$icon, description=$description, sort_order=$sort, updated_at=$now WHERE id=$id
                  """;
        });
    }

    public void DeleteCategory(string id, string revision) => Write(revision, command =>
    {
        command.Parameters.AddWithValue("$id", id);
        command.CommandText = "SELECT 1 FROM meowvos_catalog_sites WHERE category_id=$id";
        if (command.ExecuteScalar() is not null)
            throw new MeowvOSException(409, "请先移动或删除分类下的网站。", ErrorCodes.Conflict);
        command.CommandText = "DELETE FROM meowvos_catalog_categories WHERE id=$id";
    });

    public void DeleteSite(string id, string revision) => Write(revision, command =>
    {
        command.Parameters.AddWithValue("$id", id);
        command.CommandText = "DELETE FROM meowvos_catalog_sites WHERE id=$id";
    });

    private void Write(string revision, Action<SqliteCommand> prepare)
    {
        using var connection = database.OpenConnection();
        using var transaction = connection.BeginTransaction(deferred: false);
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        if (CatalogSource.ReadSnapshot(command).Revision != revision)
            throw new MeowvOSException(409, "目录已变更，请刷新后再操作。", ErrorCodes.Conflict);

        command.Parameters.Clear();
        prepare(command);
        if (command.ExecuteNonQuery() != 1)
            throw new MeowvOSException(404, "分类或网站不存在。", ErrorCodes.NotFound);
        transaction.Commit();
        source.Invalidate();
    }
}