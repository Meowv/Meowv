using System.Text.Json;

namespace Meowv.Api.Music.Recommendations;

internal sealed class MusicCandidateStore(SqliteConnectionFactory database)
{
    private readonly Lock _gate = new();
    private bool _initialized;
    private static MusicCandidateState Empty => new([], [], 0, default);

    internal void Initialize()
    {
        lock (_gate)
        {
            if (_initialized) return;
            CandidatePoolMigration.Apply(database);
            _initialized = true;
        }
    }

    public MusicCandidateState Read()
    {
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT state_json FROM music_recommendation_candidates WHERE id = 1;";
        return command.ExecuteScalar() is string json
            ? JsonSerializer.Deserialize(json, MusicCandidateJsonContext.Default.MusicCandidateState) ?? Empty
            : Empty;
    }

    public void Write(MusicCandidateState state)
    {
        Initialize();
        using var connection = database.OpenConnection();
        using var command = connection.CreateCommand();
        command.CommandText = """
                              INSERT INTO music_recommendation_candidates (id, state_json) VALUES (1, $state)
                              ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json;
                              """;
        command.Parameters.AddWithValue("$state", JsonSerializer.Serialize(state, MusicCandidateJsonContext.Default.MusicCandidateState));
        command.ExecuteNonQuery();
    }
}