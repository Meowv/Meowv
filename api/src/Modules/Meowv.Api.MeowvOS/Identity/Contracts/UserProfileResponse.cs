namespace Meowv.Api.MeowvOS.Identity.Contracts;

internal sealed record UserProfileResponse(Guid Id, string Email, long AvatarRevision, bool HasCustomAvatar)
{
    public static UserProfileResponse From(UserAccount user)
    {
        return new UserProfileResponse(user.Id, user.Email, user.AvatarRevision, user.AvatarPath is not null);
    }
}