namespace Meowv.Api.Camera.Persistence.Migrations;

/// <summary>
///     摄像头模块基线：provider 会话状态与用户授权白名单。
///     按全新数据库设计，不含旧授权码设备表；授权通过外键关联平台账户。
/// </summary>
internal static class CameraSchemaMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("xiaomi-camera", new DatabaseMigration(1, """
                                                                   CREATE TABLE xiaomi_camera_state (
                                                                       id INTEGER PRIMARY KEY CHECK(id = 1),
                                                                       sealed_credential BLOB NULL,
                                                                       created_at TEXT NOT NULL,
                                                                       updated_at TEXT NOT NULL
                                                                   );

                                                                   CREATE TABLE camera_user_grants (
                                                                       user_id TEXT PRIMARY KEY REFERENCES identity_users(id) ON DELETE CASCADE,
                                                                       granted_at TEXT NOT NULL,
                                                                       grant_id TEXT NOT NULL UNIQUE
                                                                   );
                                                                   """));
    }
}