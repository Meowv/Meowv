namespace Meowv.Api.Identity.Contracts;

internal sealed record UserProfileResponse(Guid Id, string Email, long AvatarRevision, bool HasCustomAvatar, string? DisplayName = null)
{
    public static UserProfileResponse From(UserAccount user)
    {
        return new UserProfileResponse(user.Id, user.Email, user.AvatarRevision, user.AvatarPath is not null, user.DisplayName);
    }
}
