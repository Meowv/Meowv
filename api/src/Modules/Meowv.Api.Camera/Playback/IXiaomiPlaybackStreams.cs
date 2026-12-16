namespace Meowv.Api.Camera.Playback;

/// <summary>观看引用的底层流操作。不得仅按设备号停止或控制已经换代的流。</summary>
internal interface IXiaomiPlaybackStreams
{
    XiaomiPlaybackTarget? Start(string fingerprint, long sessionVersion);
    bool IsCurrent(XiaomiPlaybackTarget target);
    bool CanAcceptRequests(XiaomiPlaybackTarget target);
    void Stop(XiaomiPlaybackTarget target);
    Task<XiaomiMotorStepResult> MotorStepAsync(XiaomiPlaybackTarget target, int operation, CancellationToken cancellationToken);
}