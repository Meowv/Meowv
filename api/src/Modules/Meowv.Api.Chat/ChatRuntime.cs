namespace Meowv.Api.Chat;

internal sealed class ChatRuntime(ChatOptions options)
{
    private volatile ModuleState _state = ModuleState.Initializing;

    public ModuleState State => options.BindingFailed ? ModuleState.Faulted : !options.Enabled ? ModuleState.Disabled : _state;
    public bool Ready => State.CanServe();

    internal void SetState(ModuleState state)
    {
        _state = state;
    }
}