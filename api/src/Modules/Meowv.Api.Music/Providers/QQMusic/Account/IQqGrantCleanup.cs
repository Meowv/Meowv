using Microsoft.Data.Sqlite;

namespace Meowv.Api.Music.Providers.QQMusic.Account;

internal interface IQqGrantCleanup
{
    void Clear(SqliteCommand command);
}