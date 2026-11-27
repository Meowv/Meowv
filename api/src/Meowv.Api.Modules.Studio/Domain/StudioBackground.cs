namespace Meowv.Api.Modules.Studio.Domain;

public sealed record StudioBackground(byte[] Content, string ContentType, string Revision, DateTimeOffset UpdatedAt)
{
    public string Reference => $"cloud-wallpaper:{Revision}";
}
