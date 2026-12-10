namespace Meowv.Api.Camera.Devices;

internal sealed record CameraTransportProbeResult(CameraDescriptor Camera, int TransportVendor, string Transport, bool IsCs2Compatible);