namespace Meowv.Api.MeowvOS.Catalog.Favicons;

internal sealed record FaviconAsset(byte[] Bytes, string ContentType, int Size, bool Vector = false)
{
    public bool IsSufficient(int requestedSize) => Vector || Size >= Math.Min(requestedSize, 32);
}