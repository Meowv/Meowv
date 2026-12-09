using System.Text.Json.Serialization;

namespace Meowv.Api.Camera.Providers.Xiaomi.Cloud;

[JsonSerializable(typeof(XiaomiTransportVendorRequest))]
internal partial class XiaomiCloudJsonContext : JsonSerializerContext;