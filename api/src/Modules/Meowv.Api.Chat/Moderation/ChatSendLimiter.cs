namespace Meowv.Api.Chat.Moderation;

internal sealed class ChatSendLimiter(ChatOptions options)
{
    private readonly Dictionary<string, Window> _windows = new();

    public void Check(string userId, string ip)
    {
        var now = DateTimeOffset.UtcNow;
        foreach (var key in _windows.Where(pair => now - pair.Value.Start >= TimeSpan.FromMinutes(1)).Select(pair => pair.Key).ToArray()) _windows.Remove(key);
        var user = Get("user:" + userId);
        var address = Get("ip:" + ip);
        if (now - user.Last < TimeSpan.FromMilliseconds(options.SendCooldownMs) || user.Count >= options.MessagesPerMinute || address.Count >= options.IpMessagesPerMinute)
            throw new ChatException("rate_limited", "发送太快，请稍后再试。", 429);
        user.Count++;
        user.Last = now;
        address.Count++;
    }

    private Window Get(string key)
    {
        if (!_windows.TryGetValue(key, out var window)) _windows.Add(key, window = new Window());
        return window;
    }

    private sealed class Window
    {
        public readonly DateTimeOffset Start = DateTimeOffset.UtcNow;
        public int Count;
        public DateTimeOffset Last;
    }
}