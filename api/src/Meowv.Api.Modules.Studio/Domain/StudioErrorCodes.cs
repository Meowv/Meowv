namespace Meowv.Api.Modules.Studio.Domain;

public static class StudioErrorCodes
{
    public const string Validation = "validation_failed";
    public const string Conflict = "conflict";
    public const string Unauthorized = "unauthorized";
    public const string Forbidden = "forbidden";
    public const string NotFound = "not_found";
    public const string Throttled = "throttled";
    public const string RevisionRequired = "revision_required";
    public const string RevisionConflict = "revision_conflict";
    public const string PayloadTooLarge = "payload_too_large";
}