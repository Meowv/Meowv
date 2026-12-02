namespace Meowv.Api.Modules.Studio.Infrastructure;

public static class StudioSchema
{
    public const string Owner = "studio";
    public const int Version = 2;

    public const string Ddl = """
                              CREATE TABLE studio_users (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL UNIQUE,
                                  created_at TEXT NOT NULL,
                                  avatar_path TEXT NULL,
                                  avatar_revision INTEGER NOT NULL DEFAULT 0
                              );

                              CREATE TABLE studio_sessions (
                                  token_hash TEXT PRIMARY KEY,
                                  user_id TEXT NOT NULL REFERENCES studio_users(id) ON DELETE CASCADE,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  revoked_at TEXT NULL
                              );
                              CREATE INDEX ix_studio_sessions_user ON studio_sessions(user_id);

                              CREATE TABLE studio_login_challenges (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL,
                                  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'delete')),
                                  user_id TEXT NULL REFERENCES studio_users(id) ON DELETE CASCADE,
                                  code_hash TEXT NOT NULL,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  delivery TEXT NOT NULL CHECK (delivery IN ('sending', 'sent', 'failed')),
                                  attempts INTEGER NOT NULL DEFAULT 0,
                                  consumed_at TEXT NULL,
                                  invalidated_at TEXT NULL
                              );
                              CREATE INDEX ix_studio_challenges_email ON studio_login_challenges(email, created_at);
                              CREATE INDEX ix_studio_challenges_user ON studio_login_challenges(user_id);

                              CREATE TABLE studio_preferences (
                                  user_id TEXT PRIMARY KEY REFERENCES studio_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );

                              CREATE TABLE studio_layouts (
                                  user_id TEXT PRIMARY KEY REFERENCES studio_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );
                              """;
}