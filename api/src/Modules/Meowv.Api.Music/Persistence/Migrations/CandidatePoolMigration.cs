namespace Meowv.Api.Music.Persistence.Migrations;

internal static class CandidatePoolMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("music-recommendation-candidates", new DatabaseMigration(1, """
                                                                                     CREATE TABLE music_recommendation_candidates (
                                                                                         id INTEGER PRIMARY KEY CHECK (id = 1),
                                                                                         state_json TEXT NOT NULL
                                                                                     );
                                                                                     """));
    }
}