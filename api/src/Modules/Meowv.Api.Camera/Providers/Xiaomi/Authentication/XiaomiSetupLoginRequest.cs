namespace Meowv.Api.Camera.Providers.Xiaomi.Authentication;

internal sealed record XiaomiSetupLoginRequest(string Username, string Password, string? Region);