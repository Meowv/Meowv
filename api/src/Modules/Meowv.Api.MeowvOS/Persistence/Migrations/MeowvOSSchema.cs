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
}