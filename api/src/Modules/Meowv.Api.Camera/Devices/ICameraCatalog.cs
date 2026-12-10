namespace Meowv.Api.Camera.Devices;

internal interface ICameraCatalog
{
    Task<IReadOnlyList<CameraDescriptor>> DiscoverAsync(CancellationToken cancellationToken);
}