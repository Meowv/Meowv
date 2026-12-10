namespace Meowv.Api.Music.Persistence.Migrations;

internal static class DeviceActivationMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("music-device-activation-v2", new DatabaseMigration(1, """
                                                                                CREATE TABLE music_device_activation (
                                                                                    installation_id TEXT PRIMARY KEY, device_id TEXT NOT NULL UNIQUE,
                                                                                    device_code TEXT NOT NULL, public_key BLOB NOT NULL,
                                                                                    model TEXT NOT NULL, os_version TEXT NOT NULL,
                                                                                    status TEXT NOT NULL CHECK (status IN ('pending','active','revoked')),
                                                                                    token_hash TEXT UNIQUE, encrypted_token TEXT,
                                                                                    created_at TEXT NOT NULL, activated_at TEXT, revoked_at TEXT, last_seen TEXT
                                                                                );
                                                                                CREATE UNIQUE INDEX music_device_code ON music_device_activation(device_code);
                                                                                CREATE INDEX music_device_activation_status ON music_device_activation(status,created_at);
                                                                                """));
    }
}