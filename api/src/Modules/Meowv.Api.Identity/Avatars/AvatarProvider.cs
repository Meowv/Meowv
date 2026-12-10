using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;

namespace Meowv.Api.Identity.Avatars;

/// <summary>默认头像来源（Cravatar）；按邮箱哈希获取，不向调用方暴露邮箱。</summary>
internal sealed class AvatarProvider(IHttpClientFactory clients) : IDisposable
{
    public const string ClientName = "identity-avatar";
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 16 * 1024 * 1024 });

    public void Dispose()
    {
        _cache.Dispose();
    }

    public async Task<(byte[] Content, string Type)?> GetAsync(UserAccount user, CancellationToken cancellationToken)
    {
        if (_cache.TryGetValue<(byte[], string)?>(user.Id, out var cached)) return cached;

        var hash = Convert.ToHexStringLower(MD5.HashData(Encoding.UTF8.GetBytes(user.Email)));
        (byte[] Content, string Type)? avatar = null;
        try
        {
            using var client = clients.CreateClient(ClientName);
            using var response = await client.GetAsync($"https://cn.cravatar.com/avatar/{hash}?s=200&d=404&r=g", cancellationToken);
            if (response.IsSuccessStatusCode)
            {
                var bytes = await response.Content.ReadAsByteArrayAsync(cancellationToken);
                var type = response.Content.Headers.ContentType?.MediaType;
                var extension = type switch
                {
                    "image/png" => ".png",
                    "image/jpeg" => ".jpeg",
                    "image/webp" => ".webp",
                    "image/gif" => ".gif",
                    _ => string.Empty
                };
                if (bytes.Length <= AvatarLimits.MaxBytes && ImageSignature.IsSupportedImage(bytes, extension))
                    avatar = (bytes, type!);
            }
        }
        catch (HttpRequestException)
        {
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
        }

        _cache.Set(user.Id, avatar, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = avatar is null ? TimeSpan.FromHours(1) : TimeSpan.FromHours(24),
            Size = avatar?.Content.Length ?? 1
        });
        return avatar;
    }

    public void Forget(Guid userId)
    {
        _cache.Remove(userId);
    }
}
