namespace Meowv.Api.Music.Persistence.Migrations;

internal static class QqMembershipMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("music-qq-membership", new DatabaseMigration(1, """
                                                                         CREATE TABLE music_qq_session (
                                                                             id INTEGER PRIMARY KEY CHECK (id = 1),
                                                                             sealed_credential BLOB NOT NULL
                                                                         );
                                                                         CREATE TABLE music_qq_devices (device_id TEXT PRIMARY KEY);
                                                                         """));
    }
}