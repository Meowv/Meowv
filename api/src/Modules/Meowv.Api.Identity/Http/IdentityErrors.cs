namespace Meowv.Api.Identity.Http;

internal static class IdentityErrors
{
    public const string Validation = "validation_failed";
    public const string Unauthorized = "unauthorized";
    public const string Forbidden = "forbidden";
    public const string NotFound = "not_found";
    public const string Throttled = "throttled";
    public const string PayloadTooLarge = "payload_too_large";
    public const string EmailDeliveryFailed = "email_delivery_failed";
    public const string Unavailable = "identity_unavailable";
}
