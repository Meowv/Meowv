namespace Meowv.Api.Music.Persistence.Migrations;

internal static class ChartSnapshotMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("music-charts", new DatabaseMigration(1, """
                                                                  CREATE TABLE music_chart_snapshots (
                                                                      chart_key TEXT NOT NULL,
                                                                      source_name TEXT NOT NULL,
                                                                      business_date TEXT NOT NULL,
                                                                      captured_at INTEGER NOT NULL,
                                                                      source_updated_at INTEGER NOT NULL,
                                                                      window_start INTEGER NOT NULL,
                                                                      window_end INTEGER NOT NULL,
                                                                      entries_json TEXT NOT NULL,
                                                                      PRIMARY KEY(chart_key, source_name, business_date)
                                                                  ) WITHOUT ROWID;
                                                                  """));
    }
}