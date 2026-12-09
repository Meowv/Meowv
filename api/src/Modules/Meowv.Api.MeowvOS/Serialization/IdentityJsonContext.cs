using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.MeowvOS.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(EmailChallengeRequest))]
[JsonSerializable(typeof(EmailVerificationRequest))]
[JsonSerializable(typeof(EmailChallengeResponse))]
[JsonSerializable(typeof(UserProfileResponse))]
[JsonSerializable(typeof(SetupStatsResponse))]
internal partial class IdentityJsonContext : JsonSerializerContext;