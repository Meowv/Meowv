namespace Meowv.Api.Camera.Persistence.Migrations;

internal static class XiaomiSessionMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("xiaomi-camera", new DatabaseMigration(2, """
                                                                   CREATE TABLE xiaomi_camera_state (
                                                                       id INTEGER PRIMARY KEY CHECK(id = 1),
                                                                       credentials_json TEXT NULL,
                                                                       created_at TEXT NOT NULL,
                                                                       updated_at TEXT NOT NULL
                                                                   );
                                                                   """));
    }
}