namespace Meowv.Api.Infrastructure.Modules;

public sealed class ModuleRegistry(IEnumerable<ModuleRegistration> modules, ILogger<ModuleRegistry> logger)
{
    private readonly Dictionary<string, ModuleRegistration> _modules = modules.ToDictionary(module => module.Name, StringComparer.Ordinal);

    public IEnumerable<ModuleRegistration> Modules => _modules.Values;

    internal ModuleRegistration? Find(string name)
    {
        return _modules.GetValueOrDefault(name);
    }

    public ModuleState ReadState(ModuleRegistration module, IServiceProvider services)
    {
        try
        {
            return module.GetState?.Invoke(services) ?? ModuleState.Ready;
        }
        catch (Exception error)
        {
            logger.LogWarning("无法读取模块 {Module} 状态，类型 {ErrorType}。", module.Name, error.GetType().Name);
            return ModuleState.Faulted;
        }
    }
}