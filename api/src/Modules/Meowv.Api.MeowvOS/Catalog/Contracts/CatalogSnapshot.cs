namespace Meowv.Api.MeowvOS.Catalog.Contracts;

internal sealed record CatalogSnapshot(string Revision, PresetCategory[] Categories);