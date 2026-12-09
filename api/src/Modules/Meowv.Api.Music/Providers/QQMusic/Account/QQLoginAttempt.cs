namespace Meowv.Api.Music.Providers.QQMusic.Account;

internal sealed record QQLoginAttempt(Guid Id, string Status, bool QrReady, DateTimeOffset ExpiresAt);