namespace Meowv.Api.Modules.Studio.Infrastructure;

public static class StudioBackgroundSchema
{
    public const string Owner = "studio-backgrounds";
    public const int Version = 1;

    public const string Ddl = """
                              CREATE TABLE IF NOT EXISTS studio_backgrounds (
                                  user_id TEXT PRIMARY KEY,
                                  content BLOB NOT NULL,
                                  content_type TEXT NOT NULL,
                                  revision TEXT NOT NULL,
                                  updated_at TEXT NOT NULL,
                                  FOREIGN KEY (user_id) REFERENCES studio_users(id) ON DELETE CASCADE
                              );
                              """;
}
