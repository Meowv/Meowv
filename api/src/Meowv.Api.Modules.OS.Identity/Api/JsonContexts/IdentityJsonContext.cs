using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Modules.OS.Identity.Api.JsonContexts;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(OSEmailChallengeRequest))]
[JsonSerializable(typeof(OSEmailVerificationRequest))]
[JsonSerializable(typeof(OSEmailChallengeResponse))]
[JsonSerializable(typeof(OSUserProfileResponse))]
[JsonSerializable(typeof(OSSetupStatsResponse))]
internal partial class IdentityJsonContext : JsonSerializerContext;
