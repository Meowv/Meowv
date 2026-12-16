using System.Security.Cryptography;
using System.Text.Json;

namespace Meowv.Api.Camera.Providers.Xiaomi.Authentication;

/// <summary>版本字节、随机 nonce、认证标签、密文。版本和用途同时绑定至 AAD。</summary>
internal static class XiaomiSessionEnvelope
{
    private const int HeaderLength = 1 + 12 + 16;
    private const int MaxPayloadLength = 64 * 1024;
    private static ReadOnlySpan<byte> Purpose => "meowv/camera/xiaomi-session/v1"u8;

    internal static AesGcm CreateCipher(string? key)
    {
        Span<byte> bytes = stackalloc byte[32];
        try
        {
            if (key is not { Length: 44 } || !Convert.TryFromBase64String(key, bytes, out var length) || length != bytes.Length)
                throw new CryptographicException("摄像头会话密钥缺失或格式无效。");
            return new AesGcm(bytes, 16);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(bytes);
        }
    }

    internal static byte[] Seal(AesGcm cipher, XiaomiCloudCredentials credentials)
    {
        var plaintext = JsonSerializer.SerializeToUtf8Bytes(credentials, XiaomiStorageJsonContext.Default.XiaomiCloudCredentials);
        try
        {
            if (plaintext.Length > MaxPayloadLength) throw new CryptographicException();
            var envelope = new byte[HeaderLength + plaintext.Length];
            envelope[0] = 1;
            var nonce = envelope.AsSpan(1, 12);
            RandomNumberGenerator.Fill(nonce);
            cipher.Encrypt(nonce, plaintext, envelope.AsSpan(HeaderLength), envelope.AsSpan(13, 16), Purpose);
            return envelope;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }

    internal static XiaomiCloudCredentials Open(AesGcm cipher, byte[] envelope)
    {
        if (envelope.Length is <= HeaderLength or > HeaderLength + MaxPayloadLength || envelope[0] != 1)
            throw new CryptographicException();
        var plaintext = new byte[envelope.Length - HeaderLength];
        try
        {
            cipher.Decrypt(envelope.AsSpan(1, 12), envelope.AsSpan(HeaderLength), envelope.AsSpan(13, 16), plaintext, Purpose);
            return JsonSerializer.Deserialize(plaintext, XiaomiStorageJsonContext.Default.XiaomiCloudCredentials)
                   ?? throw new CryptographicException();
        }
        finally
        {
            CryptographicOperations.ZeroMemory(plaintext);
        }
    }
}