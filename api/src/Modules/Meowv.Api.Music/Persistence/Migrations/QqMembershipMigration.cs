namespace Meowv.Api.Music.Persistence.Migrations;

/// <summary>
///     QQ 音乐 VIP 白名单基线。按全新数据库设计：不含设备授权表，也不迁移历史会话；
///     授权目标通过外键关联平台账户，账户删除时级联清理。
/// </summary>
internal static class QqMembershipMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("music-qq-membership",
            new DatabaseMigration(1, """
                                     CREATE TABLE music_qq_session (
                                         id INTEGER PRIMARY KEY CHECK (id = 1),
                                         sealed_credential BLOB NOT NULL
                                     );

                                     CREATE TABLE music_qq_users (
                                         user_id TEXT PRIMARY KEY REFERENCES identity_users(id) ON DELETE CASCADE
                                     );
                                     """));
    }
}