namespace Meowv.Api.Host.System.Authentication;

internal static class AccessCodeMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("auth", new DatabaseMigration(1, """
                                                          CREATE TABLE auth_state (
                                                              id INTEGER PRIMARY KEY CHECK(id = 1),
                                                              access_code_salt BLOB NOT NULL,
                                                              access_code_hash BLOB NOT NULL,
                                                              access_code_version INTEGER NOT NULL CHECK(access_code_version > 0),
                                                              access_code_updated_at TEXT NOT NULL
                                                          );
                                                          """));
    }
}