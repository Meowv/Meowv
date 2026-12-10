namespace Meowv.Api.Camera.Providers.Xiaomi.Authentication;

internal sealed record XiaomiSetupResponse(string Status, Guid? AttemptId, string? VerificationKind, string? VerificationDestination, bool? UsedCachedSession)
{
    public static XiaomiSetupResponse NeedsVerification(Guid attemptId, string kind, string? destination)
    {
        return new XiaomiSetupResponse("verification_required", attemptId, kind, destination, null);
    }

    public static XiaomiSetupResponse Completed(bool usedCachedSession)
    {
        return new XiaomiSetupResponse("completed", null, null, null, usedCachedSession);
    }

    public static XiaomiSetupResponse LoginRequired()
    {
        return new XiaomiSetupResponse("login_required", null, null, null, false);
    }
}