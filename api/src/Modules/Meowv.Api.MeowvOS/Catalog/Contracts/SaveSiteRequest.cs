namespace Meowv.Api.MeowvOS.Catalog.Contracts;

internal sealed record SaveSiteRequest(
    string Revision,
    string? Id,
    string CategoryId,
    string Title,
    string Url,
    string? Icon,
    string? Description,
    int SortOrder);