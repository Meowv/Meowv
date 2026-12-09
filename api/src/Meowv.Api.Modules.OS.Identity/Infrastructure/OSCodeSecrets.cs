using System.Security.Cryptography;
using System.Text;

namespace Meowv.Api.Modules.OS.Identity.Infrastructure;

public sealed class OSCodeSecrets
{
    private readonly byte[] _key = RandomNumberGenerator.GetBytes(32);

    public string CodeHash(Guid challengeId, string code)
    {
        return Convert.ToHexString(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes($"{challengeId:N}:{code}")));
    }

    public static string SessionHash(string token)
    {
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
    }
}