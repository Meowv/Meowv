namespace Meowv.Api.Identity.Persistence.Migrations;

/// <summary>
///     平台身份的数据库基线。按全新环境设计：不含旧 MeowvOS 账户表，也不提供数据迁移。
/// </summary>
internal static class IdentitySchema
{
    public const string Owner = "identity";
    public const int Version = 1;

    public const string Ddl = """
                              CREATE TABLE identity_users (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL UNIQUE,
                                  display_name TEXT NULL,
                                  created_at TEXT NOT NULL,
                                  avatar_path TEXT NULL,
                                  avatar_revision INTEGER NOT NULL DEFAULT 0
                              );

                              CREATE TABLE identity_sessions (
                                  token_hash TEXT PRIMARY KEY,
                                  user_id TEXT NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  revoked_at TEXT NULL
                              );
                              CREATE INDEX ix_identity_sessions_user ON identity_sessions(user_id);

                              CREATE TABLE identity_login_challenges (
                                  id TEXT PRIMARY KEY,
                                  email TEXT NOT NULL,
                                  purpose TEXT NOT NULL CHECK (purpose IN ('login', 'delete')),
                                  user_id TEXT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
                                  code_hash TEXT NOT NULL,
                                  created_at TEXT NOT NULL,
                                  expires_at TEXT NOT NULL,
                                  delivery TEXT NOT NULL CHECK (delivery IN ('sending', 'sent', 'failed')),
                                  attempts INTEGER NOT NULL DEFAULT 0,
                                  consumed_at TEXT NULL,
                                  invalidated_at TEXT NULL
                              );
                              CREATE INDEX ix_identity_challenges_email ON identity_login_challenges(email, created_at);
                              CREATE INDEX ix_identity_challenges_user ON identity_login_challenges(user_id);
                              """;
}