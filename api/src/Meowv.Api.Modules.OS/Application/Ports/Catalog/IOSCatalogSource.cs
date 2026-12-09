
namespace Meowv.Api.Modules.OS.Application.Ports.Catalog;

public interface IOSCatalogSource
{
    OSPresetCategory[] GetCategories();
}