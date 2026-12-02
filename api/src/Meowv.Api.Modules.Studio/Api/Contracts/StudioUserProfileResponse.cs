namespace Meowv.Api.Modules.Studio.Api.Contracts;

public sealed record StudioUserProfileResponse(Guid Id, string Email, long AvatarRevision, bool HasCustomAvatar)
{
    public static StudioUserProfileResponse From(StudioUser user)
    {
        return new StudioUserProfileResponse(user.Id, user.Email, user.AvatarRevision, user.AvatarPath is not null);
    }
}