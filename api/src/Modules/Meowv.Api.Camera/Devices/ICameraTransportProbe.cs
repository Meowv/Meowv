namespace Meowv.Api.Camera.Devices;

internal interface ICameraTransportProbe
{
    Task<CameraTransportProbeResult> ProbeAsync(CameraDescriptor camera, CancellationToken cancellationToken);
}