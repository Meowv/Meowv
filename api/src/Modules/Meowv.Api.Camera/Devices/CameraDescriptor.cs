namespace Meowv.Api.Camera.Devices;

internal sealed record CameraDescriptor(string Id, string Model, string DisplayName, string Region, bool IsOnline, int? TransportVendor);