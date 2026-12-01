namespace Meowv.Api.Modules.XiaomiCamera.Infrastructure.Cloud;

public sealed record XiaomiLoginAttempt(Guid? AttemptId, XiaomiCloudCredentials? Credentials, string? VerificationDestination, string? VerificationKind)
{
    public bool IsAuthenticated => Credentials is not null;

    public static XiaomiLoginAttempt Authenticated(XiaomiCloudCredentials credentials)
    {
        return new XiaomiLoginAttempt(null, credentials, null, null);
    }

    public static XiaomiLoginAttempt NeedsVerification(Guid attemptId, string? destination, string kind)
    {
        return new XiaomiLoginAttempt(attemptId, null, destination, kind);
    }
}