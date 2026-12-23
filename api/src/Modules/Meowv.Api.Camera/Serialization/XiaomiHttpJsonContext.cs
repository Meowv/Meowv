using System.Text.Json;
using System.Text.Json.Serialization;

using Meowv.Api.Camera.Streaming.WebRtc;

namespace Meowv.Api.Camera.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web)]
[JsonSerializable(typeof(XiaomiModuleHealthResponse))]
[JsonSerializable(typeof(XiaomiSetupLoginRequest))]
[JsonSerializable(typeof(XiaomiSetupVerificationRequest))]
[JsonSerializable(typeof(List<XiaomiPlaybackCamera>))]
[JsonSerializable(typeof(XiaomiPlaybackSessionRequest))]
[JsonSerializable(typeof(WebRtcCapabilities))]
[JsonSerializable(typeof(WebRtcOffer))]
[JsonSerializable(typeof(WebRtcAnswer))]
[JsonSerializable(typeof(XiaomiMotorStepRequest))]
[JsonSerializable(typeof(XiaomiMotorStepResponse))]
[JsonSerializable(typeof(XiaomiPlaybackSessionResponse))]
[JsonSerializable(typeof(XiaomiSetupResponse))]
[JsonSerializable(typeof(XiaomiPlaybackPreparation))]
[JsonSerializable(typeof(CameraAccessResponse))]
[JsonSerializable(typeof(CameraGrantSummary[]))]
[JsonSerializable(typeof(CameraGrantListResponse))]
internal partial class XiaomiHttpJsonContext : JsonSerializerContext;