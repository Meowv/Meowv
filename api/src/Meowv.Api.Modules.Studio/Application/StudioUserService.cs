using System.Buffers;
using System.Net;
using System.Text;
using System.Text.Json;

namespace Meowv.Api.Modules.Studio.Application;

public sealed class StudioUserService(
    IStudioStore store,
    IStudioPasswordHasher hasher,
    IStudioOneTimeTokenService oneTimeTokens,
    IStudioEmailSender email,
    IStudioUserAssetStore assets,
    IStudioClock clock,
    StudioOptions options)
{
    private static readonly HashSet<string> AllowedPreferenceKeys = new(StringComparer.OrdinalIgnoreCase)
    {
        "language",
        "backgroundImage",
        "lockIdleTimeout",
        "linkOpenMode",
        "searchMode"
    };

    public async Task<StudioAccountResult<StudioUser>> GetProfileAsync(Guid userId, CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        return user is null
            ? StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.NotFound, "账号不存在。")
            : StudioAccountResult<StudioUser>.Success(user);
    }

    public async Task<StudioAccountResult<StudioUser>> UpdateProfileAsync(
        Guid userId,
        string? usernameInput,
        string? emailInput,
        CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user is null) return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.NotFound, "账号不存在。");

        var now = clock.UtcNow;
        var changed = false;
        var emailChanged = false;
        StudioEmailToken? token = null;
        StudioOutboxMessage? outbox = null;

        if (usernameInput is not null)
        {
            var username = StudioAccountRules.NormaliseUsername(usernameInput);
            var validation = StudioAccountRules.ValidateUsername(username);
            if (validation is not null) return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.Validation, validation);

            if (!string.Equals(username, user.Username, StringComparison.Ordinal))
            {
                if (await store.UsernameExistsAsync(username, cancellationToken))
                    return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.Conflict, "用户名已被占用。");

                user.Username = username;
                user.UsernameLower = username.ToLowerInvariant();
                changed = true;
            }
        }

        if (emailInput is not null)
        {
            var address = StudioAccountRules.NormaliseEmail(emailInput);
            var validation = StudioAccountRules.ValidateEmail(address);
            if (validation is not null) return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.Validation, validation);

            if (!string.Equals(address, user.Email, StringComparison.Ordinal))
            {
                if (await store.EmailExistsAsync(address, cancellationToken))
                    return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.Conflict, "邮箱已被占用。");

                if (options.RequireEmailVerification && !email.IsConfigured)
                    return StudioAccountResult<StudioUser>.Failure(StudioErrorCodes.EmailNotConfigured, "服务器未配置邮件发送，无法修改邮箱。");

                user.Email = address;
                changed = true;
                emailChanged = true;

                if (options.RequireEmailVerification)
                {
                    user.EmailVerified = false;
                    user.EmailVerifiedAt = null;
                    var plaintext = oneTimeTokens.CreateToken();
                    token = NewEmailToken(user, plaintext, now);
                    outbox = NewOutbox(user, plaintext, now);
                }
            }
        }

        if (!changed) return StudioAccountResult<StudioUser>.Success(user);

        user.UpdatedAt = now;
        user.Revision += 1;
        await store.UpdateProfileAsync(user, token, outbox, emailChanged, cancellationToken);
        return StudioAccountResult<StudioUser>.Success(user);
    }

    public async Task<StudioAccountResult<StudioPreferencesDocument>> GetPreferencesAsync(Guid userId, CancellationToken cancellationToken)
    {
        var record = await store.GetPreferencesAsync(userId, cancellationToken);
        return StudioAccountResult<StudioPreferencesDocument>.Success(new StudioPreferencesDocument
        {
            Preferences = ParsePreferences(record?.Json),
            UpdatedAt = record?.UpdatedAt
        });
    }

    public async Task<StudioAccountResult<StudioPreferencesDocument>> UpdatePreferencesAsync(
        Guid userId,
        Dictionary<string, JsonElement> incoming,
        CancellationToken cancellationToken,
        bool merge = false)
    {
        var filtered = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
        foreach (var field in incoming)
            if (AllowedPreferenceKeys.TryGetValue(field.Key, out var canonicalName) &&
                IsValidPreferenceValue(canonicalName, field.Value))
                filtered[canonicalName] = field.Value;

        if (merge && filtered.Count == 0) return await GetPreferencesAsync(userId, cancellationToken);
        var now = clock.UtcNow;
        var record = new StudioPreferences
        {
            UserId = userId,
            Json = SerializePreferences(filtered),
            UpdatedAt = now
        };
        if (merge)
            filtered = ParsePreferences(await store.MergePreferencesAsync(record, cancellationToken));
        else
            await store.UpsertPreferencesAsync(record, cancellationToken);

        return StudioAccountResult<StudioPreferencesDocument>.Success(new StudioPreferencesDocument
        {
            Preferences = filtered,
            UpdatedAt = now
        });
    }

    public async Task<StudioAccountResult<bool>> ChangePasswordAsync(
        Guid userId,
        string currentTokenId,
        string currentPassword,
        string newPassword,
        CancellationToken cancellationToken)
    {
        var validation = StudioAccountRules.ValidatePassword(newPassword);
        if (validation is not null) return StudioAccountResult<bool>.Failure(StudioErrorCodes.Validation, validation);

        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user is null) return StudioAccountResult<bool>.Failure(StudioErrorCodes.Unauthorized, "登录状态无效。");

        if (!hasher.Verify(currentPassword, user.PasswordHash).Success)
            return StudioAccountResult<bool>.Failure(StudioErrorCodes.InvalidCredentials, "当前密码不正确。");

        return await store.ChangePasswordAsync(userId, user.PasswordHash, hasher.Hash(newPassword), currentTokenId, clock.UtcNow, cancellationToken)
            ? StudioAccountResult<bool>.Success(true)
            : StudioAccountResult<bool>.Failure(StudioErrorCodes.Conflict, "账号密码已变化，请刷新后重试。");
    }

    public async Task<StudioAccountResult<bool>> DeleteAccountAsync(Guid userId, string password, CancellationToken cancellationToken)
    {
        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user is null) return StudioAccountResult<bool>.Failure(StudioErrorCodes.NotFound, "账号不存在。");

        if (!hasher.Verify(password, user.PasswordHash).Success)
            return StudioAccountResult<bool>.Failure(StudioErrorCodes.InvalidCredentials, "密码不正确。");

        if (user.Role == StudioUserRole.Admin && await store.CountUsableAdminsAsync(userId, cancellationToken) == 0)
            return StudioAccountResult<bool>.Failure(StudioErrorCodes.LastAdmin, "这是最后一个可登录的管理员账号，无法注销。");

        var avatar = await store.DeleteUserAsync(userId, cancellationToken);
        if (avatar is not null) await assets.DeleteAsync(avatar, CancellationToken.None);
        return StudioAccountResult<bool>.Success(true);
    }

    public async Task<StudioAccountResult<List<StudioSession>>> ListSessionsAsync(Guid userId, CancellationToken cancellationToken)
    {
        var sessions = await store.ListActiveSessionsAsync(userId, clock.UtcNow, cancellationToken);
        return StudioAccountResult<List<StudioSession>>.Success(sessions);
    }

    public async Task<StudioAccountResult<int>> RevokeOtherSessionsAsync(Guid userId, string currentTokenId, CancellationToken cancellationToken)
    {
        var revoked = await store.RevokeAllSessionsAsync(userId, clock.UtcNow, currentTokenId, cancellationToken);
        return StudioAccountResult<int>.Success(revoked);
    }

    public async Task<StudioAccountResult<string>> SaveAvatarAsync(
        Guid userId,
        byte[] content,
        string extension,
        CancellationToken cancellationToken)
    {
        if (content.Length == 0) return StudioAccountResult<string>.Failure(StudioErrorCodes.Validation, "请选择图片文件。");
        if (content.Length > options.AvatarMaxBytes)
            return StudioAccountResult<string>.Failure(StudioErrorCodes.PayloadTooLarge, "头像不能超过 2 MB。");
        if (!IsSupportedImage(content, extension))
            return StudioAccountResult<string>.Failure(StudioErrorCodes.Validation, "仅支持 PNG / JPEG / WebP / GIF。");

        var user = await store.FindUserByIdAsync(userId, cancellationToken);
        if (user is null) return StudioAccountResult<string>.Failure(StudioErrorCodes.NotFound, "账号不存在。");

        var fileName = $"avatar-{Guid.NewGuid():N}{extension.ToLowerInvariant()}";
        var relative = await assets.SaveAsync(userId, fileName, content, cancellationToken);
        (string? PreviousPath, long Revision)? updated;
        try
        {
            updated = await store.SetAvatarAsync(userId, relative, clock.UtcNow, cancellationToken);
        }
        catch
        {
            await assets.DeleteAsync(relative, CancellationToken.None);
            throw;
        }

        if (updated is not { } avatar)
        {
            await assets.DeleteAsync(relative, CancellationToken.None);
            return StudioAccountResult<string>.Failure(StudioErrorCodes.NotFound, "账号不存在。");
        }

        if (avatar.PreviousPath is not null) await assets.DeleteAsync(avatar.PreviousPath, CancellationToken.None);
        return StudioAccountResult<string>.Success($"/api/studio/user/avatar?v={avatar.Revision}");
    }

    public async Task<StudioAccountResult<bool>> RemoveAvatarAsync(Guid userId, CancellationToken cancellationToken)
    {
        var updated = await store.SetAvatarAsync(userId, null, clock.UtcNow, cancellationToken);
        if (updated is not { } avatar)
            return StudioAccountResult<bool>.Failure(StudioErrorCodes.NotFound, "账号不存在。");

        if (avatar.PreviousPath is not null) await assets.DeleteAsync(avatar.PreviousPath, CancellationToken.None);
        return StudioAccountResult<bool>.Success(true);
    }

    public async Task<StudioAccountResult<string>> ResolveAvatarAsync(
        Guid targetUserId,
        Guid callerUserId,
        bool callerIsAdmin,
        CancellationToken cancellationToken)
    {
        if (targetUserId != callerUserId && !callerIsAdmin)
            return StudioAccountResult<string>.Failure(StudioErrorCodes.Forbidden, "没有权限读取该头像。");

        var user = await store.FindUserByIdAsync(targetUserId, cancellationToken);
        if (user?.AvatarPath is null)
            return StudioAccountResult<string>.Failure(StudioErrorCodes.NotFound, "头像不存在。");

        var absolute = assets.Resolve(user.AvatarPath);
        if (absolute is null || !File.Exists(absolute))
            return StudioAccountResult<string>.Failure(StudioErrorCodes.NotFound, "头像不存在。");

        return StudioAccountResult<string>.Success(absolute);
    }

    public static bool IsSupportedImage(ReadOnlySpan<byte> content, string extension)
    {
        return extension.ToLowerInvariant() switch
        {
            ".png" => content.Length >= 8 && content[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
            ".jpg" or ".jpeg" => content.Length >= 3 && content[0] == 0xFF && content[1] == 0xD8 && content[2] == 0xFF,
            ".gif" => content.Length >= 6 && (content[..6].SequenceEqual("GIF87a"u8) || content[..6].SequenceEqual("GIF89a"u8)),
            ".webp" => content.Length >= 12 && content[..4].SequenceEqual("RIFF"u8) && content.Slice(8, 4).SequenceEqual("WEBP"u8),
            _ => false
        };
    }

    private StudioEmailToken NewEmailToken(StudioUser user, string plaintext, DateTimeOffset now)
    {
        return new StudioEmailToken
        {
            UserId = user.Id,
            Purpose = StudioEmailTokenPurpose.VerifyEmail,
            TokenHash = oneTimeTokens.Hash(plaintext),
            CreatedAt = now,
            ExpiresAt = now.AddHours(Math.Max(1, options.EmailVerifyHours))
        };
    }

    private StudioOutboxMessage NewOutbox(StudioUser user, string plaintext, DateTimeOffset now)
    {
        var link = options.EmailLink("verify-email", plaintext);
        return new StudioOutboxMessage
        {
            UserId = user.Id,
            Purpose = StudioEmailTokenPurpose.VerifyEmail,
            Recipient = user.Email,
            Subject = "验证你的 Studio 邮箱",
            HtmlBody = $"<p>你好 {WebUtility.HtmlEncode(user.Username)}，</p><p>请点击下面的链接完成邮箱验证（{Math.Max(1, options.EmailVerifyHours)} 小时内有效）：</p><p><a href=\"{WebUtility.HtmlEncode(link)}\">验证邮箱</a></p>",
            CreatedAt = now,
            NextAttemptAt = now
        };
    }

    private static Dictionary<string, JsonElement> ParsePreferences(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return [];
        try
        {
            using var document = JsonDocument.Parse(json);
            var result = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
            if (document.RootElement.ValueKind != JsonValueKind.Object) return result;
            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (!AllowedPreferenceKeys.TryGetValue(property.Name, out var known)) continue;
                if (!IsValidPreferenceValue(known, property.Value)) continue;
                result[known] = property.Value.Clone();
            }

            return result;
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static string SerializePreferences(Dictionary<string, JsonElement> preferences)
    {
        var buffer = new ArrayBufferWriter<byte>();
        using (var writer = new Utf8JsonWriter(buffer))
        {
            writer.WriteStartObject();
            foreach (var (key, value) in preferences)
            {
                writer.WritePropertyName(key);
                value.WriteTo(writer);
            }

            writer.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.WrittenSpan);
    }

    private static bool IsValidPreferenceValue(string key, JsonElement value)
    {
        return key switch
        {
            "language" => value.ValueKind == JsonValueKind.String &&
                          value.GetString() is "zh" or "en",
            "backgroundImage" => value.ValueKind == JsonValueKind.Null ||
                                 (value.ValueKind == JsonValueKind.String &&
                                  IsSafeRemoteWallpaper(value.GetString())),
            "lockIdleTimeout" => value.ValueKind == JsonValueKind.Number &&
                                 value.TryGetInt32(out var seconds) && seconds is >= 0 and <= 31_536_000,
            "linkOpenMode" => value.ValueKind == JsonValueKind.String &&
                              value.GetString() is "new-tab" or "same-tab",
            "searchMode" => value.ValueKind == JsonValueKind.String &&
                            value.GetString() is "web" or "bing" or "desktop",
            _ => false
        };
    }

    private static bool IsSafeRemoteWallpaper(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 64 * 1024) return false;
        if (value.StartsWith("cloud-wallpaper:", StringComparison.Ordinal))
            return value.Length == 80 && value["cloud-wallpaper:".Length..]
                .All(character => character is >= '0' and <= '9' or >= 'a' and <= 'f');
        if (value.StartsWith("builtin-wallpaper:", StringComparison.Ordinal))
            return int.TryParse(value["builtin-wallpaper:".Length..], out var index) && index >= 0;
        if (value.StartsWith("/assets/", StringComparison.Ordinal)) return true;
        return Uri.TryCreate(value, UriKind.Absolute, out var uri) &&
               (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps) &&
               string.IsNullOrEmpty(uri.UserInfo);
    }
}