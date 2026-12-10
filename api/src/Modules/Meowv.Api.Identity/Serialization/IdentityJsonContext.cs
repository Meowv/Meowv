using System.Text.Json;
using System.Text.Json.Serialization;

namespace Meowv.Api.Identity.Serialization;

[JsonSourceGenerationOptions(JsonSerializerDefaults.Web, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(EmailChallengeRequest))]
[JsonSerializable(typeof(EmailVerificationRequest))]
[JsonSerializable(typeof(EmailChallengeResponse))]
[JsonSerializable(typeof(UserProfileResponse))]
[JsonSerializable(typeof(IdentityUserPage))]
[JsonSerializable(typeof(IdentityUserSummary))]
[JsonSerializable(typeof(IdentityUserSummary[]))]
[JsonSerializable(typeof(IdentityStatsResponse))]
internal partial class IdentityJsonContext : JsonSerializerContext;
