namespace Meowv.Api.Infrastructure.Database;

public sealed record DatabaseMigration(int Version, string Sql);