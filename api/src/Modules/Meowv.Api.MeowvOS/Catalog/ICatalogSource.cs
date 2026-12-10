namespace Meowv.Api.MeowvOS.Catalog;

internal interface ICatalogSource
{
    PresetCategory[] GetCategories();
}