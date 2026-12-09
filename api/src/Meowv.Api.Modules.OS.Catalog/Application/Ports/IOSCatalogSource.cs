
namespace Meowv.Api.Modules.OS.Catalog.Application.Ports;

public interface IOSCatalogSource
{
    OSPresetCategory[] GetCategories();
}