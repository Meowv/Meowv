namespace Meowv.Api.Modules.Studio.Application.Ports;

public interface IStudioCatalogSource
{
    StudioPresetCategory[] GetCategories();
}
