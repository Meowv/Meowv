namespace Meowv.Api.Camera.Providers.Xiaomi.Cloud;

internal sealed class XiaomiCloudSessionExpiredException() : XiaomiCloudException("已保存的小米登录会话已失效，请重新登录。");