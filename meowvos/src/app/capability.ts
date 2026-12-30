/**
 * 构建期能力开关。
 *
 * 注册与远程数据可用性由服务端决定；这里只保留能控制应用外壳所注册功能的构建期开关。
 */

interface CapabilityConfig {
  explore: boolean;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  return !/^(0|false|no|off)$/i.test(value.trim());
}

function readCapabilityConfig(env?: ImportMetaEnv): CapabilityConfig {
  const source = env ?? import.meta.env ?? ({} as ImportMetaEnv);
  return {
    explore: parseBoolean(source.VITE_ENABLE_EXPLORE, true),
  };
}

const capabilityConfig: CapabilityConfig = readCapabilityConfig();

/**
 * 判断指定能力在当前构建中是否启用。
 * 未知名称一律返回 `false`，避免新增开关意外暴露功能。
 */
export function isCapabilityEnabled(name: string): boolean {
  switch (name) {
    case 'explore':
      return capabilityConfig.explore;
    default:
      return false;
  }
}
