using System.Text.Json.Serialization;

namespace Meowv.Api.Camera.Serialization;

[JsonSerializable(typeof(XiaomiCloudCredentials))]
internal partial class XiaomiStorageJsonContext : JsonSerializerContext;