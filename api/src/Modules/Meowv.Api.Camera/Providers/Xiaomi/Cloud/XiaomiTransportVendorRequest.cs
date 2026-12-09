using System.Text.Json.Serialization;

namespace Meowv.Api.Camera.Providers.Xiaomi.Cloud;

internal sealed record XiaomiTransportVendorRequest(
    [property: JsonPropertyName("app_pubkey")]
    string AppPublicKey,
    [property: JsonPropertyName("did")] string DeviceId,
    [property: JsonPropertyName("support_vendors")]
    string SupportVendors);