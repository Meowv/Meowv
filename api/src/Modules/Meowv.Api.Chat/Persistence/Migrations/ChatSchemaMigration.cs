namespace Meowv.Api.Chat.Persistence.Migrations;

internal static class ChatSchemaMigration
{
    internal static void Apply(SqliteConnectionFactory database)
    {
        database.Migrate("chat", new DatabaseMigration(1, """
                                                          CREATE TABLE chat_messages (
                                                              id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, client_message_id TEXT NOT NULL,
                                                              nickname_snapshot TEXT NOT NULL, avatar_revision_snapshot INTEGER NOT NULL, content TEXT NOT NULL,
                                                              created_at TEXT NOT NULL, deleted_at TEXT, revision INTEGER NOT NULL DEFAULT 0,
                                                              UNIQUE(user_id, client_message_id)
                                                          );
                                                          CREATE INDEX ix_chat_messages_created ON chat_messages(created_at);

                                                          CREATE TABLE chat_moderation_logs (
                                                              id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, target TEXT NOT NULL,
                                                              actor TEXT, reason TEXT, created_at TEXT NOT NULL
                                                          );
                                                          CREATE INDEX ix_chat_moderation_logs_created ON chat_moderation_logs(created_at);

                                                          CREATE TABLE chat_message_replies (message_id INTEGER PRIMARY KEY, reply_to_id INTEGER NOT NULL);
                                                          CREATE INDEX ix_chat_message_replies_target ON chat_message_replies(reply_to_id);

                                                          CREATE TABLE chat_message_mentions (
                                                              message_id INTEGER NOT NULL, user_id TEXT NOT NULL, nickname_snapshot TEXT NOT NULL,
                                                              start INTEGER NOT NULL, length INTEGER NOT NULL, PRIMARY KEY(message_id, start)
                                                          );
                                                          """));
    }
}