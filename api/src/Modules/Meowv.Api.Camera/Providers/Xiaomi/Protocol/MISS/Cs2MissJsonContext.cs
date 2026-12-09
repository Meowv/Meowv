using System.Text.Json.Serialization;

namespace Meowv.Api.Camera.Providers.Xiaomi.Protocol.MISS;

[JsonSerializable(typeof(Cs2MissAuthenticationRequest))]
internal partial class Cs2MissJsonContext : JsonSerializerContext;