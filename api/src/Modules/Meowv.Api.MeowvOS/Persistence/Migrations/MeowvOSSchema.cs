namespace Meowv.Api.MeowvOS.Persistence.Migrations;

internal static class MeowvOSSchema
{
    public const string Owner = "meowvos";
    public const int Version = 2;

    public const string Ddl = """
                              CREATE TABLE meowvos_users (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL UNIQUE,
                                  created_at TEXT NOT NULL,
                                  avatar_path TEXT NULL,
                                  avatar_revision INTEGER NOT NULL DEFAULT 0
                              );

                              CREATE TABLE meowvos_sessions (
                                  token_hash TEXT PRIMARY KEY,
                                  user_id TEXT NOT NULL REFERENCES meowvos_users(id) ON DELETE CASCADE,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  revoked_at TEXT NULL
                              );
                              CREATE INDEX ix_meowvos_sessions_user ON meowvos_sessions(user_id);

                              CREATE TABLE meowvos_login_challenges (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL,
                                  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'delete')),
                                  user_id TEXT NULL REFERENCES meowvos_users(id) ON DELETE CASCADE,
                                  code_hash TEXT NOT NULL,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  delivery TEXT NOT NULL CHECK (delivery IN ('sending', 'sent', 'failed')),
                                  attempts INTEGER NOT NULL DEFAULT 0,
                                  consumed_at TEXT NULL,
                                  invalidated_at TEXT NULL
                              );
                              CREATE INDEX ix_meowvos_challenges_email ON meowvos_login_challenges(email, created_at);
                              CREATE INDEX ix_meowvos_challenges_user ON meowvos_login_challenges(user_id);

                              CREATE TABLE meowvos_preferences (
                                  user_id TEXT PRIMARY KEY REFERENCES meowvos_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );

                              CREATE TABLE meowvos_layouts (
                                  user_id TEXT PRIMARY KEY REFERENCES meowvos_users(id) ON DELETE CASCADE,
                                  json TEXT NOT NULL,
                                  revision INTEGER NOT NULL,
                                  updated_at TEXT NOT NULL
                              );
                              """;
}