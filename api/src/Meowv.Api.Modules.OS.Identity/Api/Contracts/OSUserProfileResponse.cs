
namespace Meowv.Api.Modules.OS.Identity.Api.Contracts;

public sealed record OSUserProfileResponse(Guid Id, string Email, long AvatarRevision, bool HasCustomAvatar)
{
    public static OSUserProfileResponse From(OSUser user)
    {
        return new OSUserProfileResponse(user.Id, user.Email, user.AvatarRevision, user.AvatarPath is not null);
    }
}