using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Meowv.Api.Chat.Persistence;

internal static class ChatSql
{
    internal static string Time(DateTimeOffset value)
    {
        return value.ToUniversalTime().ToString("O", CultureInfo.InvariantCulture);
    }

    internal static DateTimeOffset Parse(string value)
    {
        return DateTimeOffset.Parse(value, CultureInfo.InvariantCulture);
    }

    internal static DateTimeOffset? OptionalTime(SqliteDataReader reader, int index)
    {
        return reader.IsDBNull(index) ? null : Parse(reader.GetString(index));
    }

    internal static SqliteCommand Command(SqliteConnection connection, string sql, params (string Name, object? Value)[] parameters)
    {
        var command = connection.CreateCommand();
        command.CommandText = sql;
        foreach (var (name, value) in parameters) command.Parameters.AddWithValue(name, value ?? DBNull.Value);
        return command;
    }
}