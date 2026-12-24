namespace Meowv.Api.MeowvOS.Persistence.Migrations;

/// <summary>
///     桌面数据基线。账户由 Identity 模块拥有，这里只保存与桌面相关的表，
///     通过外键引用 <c>identity_users</c> 保证删除账户时级联清理。
/// </summary>
internal static class MeowvOSSchema
{
    public const string Owner = "meowvos";
    public const int Version = 1;

    public const string Ddl = """
                              CREATE TABLE meowvos_preferences (
                                  user_id TEXT PRIMARY KEY REFERENCES identity_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );

                              CREATE TABLE meowvos_layouts (
                                  user_id TEXT PRIMARY KEY REFERENCES identity_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );
                              """;

    public const string CatalogDdl = """
                                     CREATE TABLE meowvos_catalog_categories (
                                         id TEXT PRIMARY KEY NOT NULL,
                                         name TEXT NOT NULL,
                                         icon TEXT NOT NULL,
                                         sort_order INTEGER NOT NULL
                                     );
                                     CREATE TABLE meowvos_catalog_sites (
                                         id TEXT PRIMARY KEY NOT NULL,
                                         category_id TEXT NOT NULL REFERENCES meowvos_catalog_categories(id) ON DELETE RESTRICT,
                                         title TEXT NOT NULL,
                                         url TEXT NOT NULL,
                                         icon TEXT NOT NULL,
                                         description TEXT NOT NULL,
                                         sort_order INTEGER NOT NULL,
                                         created_at TEXT NOT NULL,
                                         updated_at TEXT NOT NULL
                                     );
                                     CREATE INDEX meowvos_catalog_sites_category ON meowvos_catalog_sites(category_id, sort_order);
                                     CREATE INDEX meowvos_catalog_sites_url ON meowvos_catalog_sites(url);
                                     """;
}