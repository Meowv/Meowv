namespace Meowv.Api.Modules.Studio.Infrastructure;

internal static class StudioIdentitySchema
{
    public const string Owner = "studio-external-identities";
    public const int Version = 1;
    public const string Ddl = """
        CREATE TABLE IF NOT EXISTS studio_external_identities (
            user_id TEXT NOT NULL,
            provider TEXT NOT NULL CHECK(provider IN ('github','google','wechat')),
            subject TEXT NOT NULL CHECK(length(subject) BETWEEN 1 AND 255),
            linked_at TEXT NOT NULL,
            PRIMARY KEY(user_id, provider),
            UNIQUE(provider, subject),
            FOREIGN KEY(user_id) REFERENCES studio_users(id) ON DELETE CASCADE
        );
        """;
}
