namespace Meowv.Api.MeowvOS.Catalog;

internal interface ICatalogSource
{
    CatalogSnapshot Read(bool refresh = false);
    void Invalidate();

    PresetCategory[] GetCategories()
    {
        return Read().Categories;
    }
}