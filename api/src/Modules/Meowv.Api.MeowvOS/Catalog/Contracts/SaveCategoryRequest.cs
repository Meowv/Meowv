namespace Meowv.Api.MeowvOS.Catalog.Contracts;

internal sealed record SaveCategoryRequest(string Revision, string? Id, string Name, string Icon, int SortOrder);