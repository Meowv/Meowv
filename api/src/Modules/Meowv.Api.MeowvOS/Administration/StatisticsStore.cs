namespace Meowv.Api.MeowvOS.Administration;

/// <summary>只统计桌面自有数据；账户、会话与验证码统计归 Identity 模块。</summary>
internal sealed class StatisticsStore(MeowvOSDatabase database)
{
    internal async Task<MeowvOSStatsResponse> GetStatsAsync(CancellationToken cancellationToken)
    {
        await using var connection = database.OpenConnection();
        await using var command = connection.CreateCommand();
        command.CommandText = """
                              WITH RECURSIVE items(value) AS (
                                SELECT item.value FROM meowvos_layouts, json_each(meowvos_layouts.json,'$.pages') page, json_each(page.value) item
                                UNION ALL
                                SELECT child.value FROM items, json_each(items.value,'$.children') child
                              )
                              SELECT (SELECT COUNT(*) FROM meowvos_layouts),
                                     (SELECT COUNT(*) FROM items),
                                     (SELECT COUNT(*) FROM meowvos_preferences);
                              """;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        await reader.ReadAsync(cancellationToken);
        return new MeowvOSStatsResponse(reader.GetInt64(0), reader.GetInt64(1), reader.GetInt64(2));
    }
}
