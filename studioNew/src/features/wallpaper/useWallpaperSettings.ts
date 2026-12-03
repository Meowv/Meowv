import { computed, inject, onBeforeUnmount, ref, watch } from 'vue';
import { ApiError, studioApi } from '@/core/api';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { Translate } from '@/i18n';
import { isAllowedLinkUrl } from '@/shared/urlPolicy';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { DEFAULT_WALLPAPER } from './builtin';
import { canDisplayWallpaper, prepareLocalWallpaper, MAX_LOCAL_WALLPAPER_BYTES } from './wallpaper';
import {
  saveLocalWallpaper,
  removeLocalWallpaper,
  readLocalWallpaper,
  isLocalWallpaper,
  isCloudWallpaper,
  cacheCloudWallpaper,
  removeCloudWallpaperCache,
} from './wallpaperStorage';
import { useWallpaperUrl } from './useWallpaperUrl';

interface WallpaperPreferences {
  backgroundImage: string;
  displayBackgroundImage: string;
  previewWallpaper: (reference: string) => void;
  clearWallpaperPreview: () => void;
  setBackgroundImage: (reference: string) => Promise<boolean>;
  adoptCloudWallpaper: (reference: string) => Promise<boolean>;
  queueCloudWallpaperMutation: <T>(operation: () => Promise<T>) => Promise<T>;
  pullRemote: () => Promise<boolean>;
}

export function useWallpaperSettings(
  settings: WallpaperPreferences,
  isAuthenticated: () => boolean,
  t: Translate,
) {
  const boot = inject(BOOT_RESULT_KEY);
  const folderStorageKey = computed(
    () => boot?.scopeStorage.value?.keyOf('wallpaper-folder') ?? null,
  );
  const {
    url: wallpaperUrl,
    unavailable: wallpaperUnavailable,
    refresh: retryWallpaper,
  } = useWallpaperUrl(
    () => settings.displayBackgroundImage,
    () => boot?.scopeStorage.value ?? null,
    DEFAULT_WALLPAPER,
  );

  const customUrl = ref('');
  const catalogOpen = ref(false);
  const checkingWallpaper = ref(false);
  const savingWallpaper = ref(false);
  /** 未持久化的壁纸候选；应用时写入，取消时恢复已保存的图片。 */
  const pendingWallpaper = ref<string | null>(null);
  let pendingLocalReference: string | null = null;
  const confirmCloudRemoval = ref<string | null>(null);
  const canUploadWallpaper = computed(() => isLocalWallpaper(settings.backgroundImage));
  const cloudWallpaper = computed(() => isCloudWallpaper(settings.backgroundImage));

  let wallpaperRequest: AbortController | undefined;

  onBeforeUnmount(() => {
    wallpaperRequest?.abort();
    // 未应用就关闭选择器，会恢复已保存的壁纸。
    cancelWallpaperPreview();
    dismissToastKey('wallpaper');
  });

  function reportWallpaperUnavailable(cloud: boolean): void {
    showToast(
      t(cloud ? 'settings.wallpaper.cloud.unavailable' : 'settings.wallpaper.localUnavailable'),
      {
        kind: 'error',
        key: 'wallpaper',
        action: {
          label: t('common.retry'),
          // 状态未变化时 watch 不会重跑，这里补一次提示，保证重试也有反馈。
          run: () =>
            void retryCurrentWallpaper().then(() => {
              if (wallpaperUnavailable.value) reportWallpaperUnavailable(cloudWallpaper.value);
            }),
        },
      },
    );
  }

  // 壁纸长期不可用时给出可重试的提示；恢复后立即撤掉。
  watch(
    [wallpaperUnavailable, cloudWallpaper],
    ([unavailable, cloud]) => {
      if (unavailable) reportWallpaperUnavailable(cloud);
      else dismissToastKey('wallpaper');
    },
    { immediate: true },
  );

  function startWallpaperChoice(): AbortSignal {
    wallpaperRequest?.abort();
    wallpaperRequest = new AbortController();
    dismissToastKey('wallpaper-error');
    dismissToastKey('cloud-message');
    confirmCloudRemoval.value = null;
    checkingWallpaper.value = false;
    return wallpaperRequest.signal;
  }

  /** 暂存候选用于视觉预览；应用之前不写入任何内容。 */
  function stageWallpaper(reference: string, localReference?: string): void {
    pendingWallpaper.value = reference;
    pendingLocalReference = localReference ?? null;
    settings.previewWallpaper(reference);
    dismissToastKey('wallpaper-error');
  }

  function cancelWallpaperPreview(): void {
    settings.clearWallpaperPreview();
    pendingWallpaper.value = null;
    if (pendingLocalReference && boot?.scopeStorage.value) {
      void removeLocalWallpaper(boot.scopeStorage.value, pendingLocalReference).catch(() => {});
    }
    pendingLocalReference = null;
    dismissToastKey('wallpaper-error');
  }

  async function applyWallpaperPreview(): Promise<void> {
    const reference = pendingWallpaper.value;
    if (!reference) return;
    const saved = await saveWallpaper(reference, startWallpaperChoice());
    if (!saved) return;
    pendingWallpaper.value = null;
    pendingLocalReference = null;
    settings.clearWallpaperPreview();
  }

  async function saveWallpaper(
    url: string,
    signal: AbortSignal,
    alreadySynced = false,
  ): Promise<boolean> {
    if (signal.aborted) return false;
    const scope = boot?.scopeStorage.value;
    const previous = settings.backgroundImage;
    savingWallpaper.value = true;
    try {
      const saved = alreadySynced
        ? await settings.adoptCloudWallpaper(url)
        : await settings.setBackgroundImage(url);
      if (saved && scope && previous !== url) {
        void removeLocalWallpaper(scope, previous).catch(() => {});
        void removeCloudWallpaperCache(scope, previous).catch(() => {});
      }
      return saved;
    } catch {
      if (!signal.aborted)
        showToast(t('settings.wallpaper.saveFailed'), { kind: 'error', key: 'wallpaper-error' });
      return false;
    } finally {
      if (!signal.aborted) savingWallpaper.value = false;
    }
  }

  async function validateAndPreviewWallpaper(url: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) return;
    checkingWallpaper.value = true;
    const usable = await canDisplayWallpaper(url, signal);
    if (signal.aborted) return;
    checkingWallpaper.value = false;
    if (!usable) {
      showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'wallpaper-error' });
      return;
    }
    stageWallpaper(url);
  }

  function chooseBuiltin(url: string): void {
    if (savingWallpaper.value) return;
    stageWallpaper(url);
  }

  async function applyCustomUrl(): Promise<void> {
    const value = customUrl.value.trim();
    if (savingWallpaper.value || value === '') return;
    const signal = startWallpaperChoice();
    if (!isAllowedLinkUrl(value)) {
      showToast(t('settings.wallpaper.urlInvalid'), { kind: 'error', key: 'wallpaper-error' });
      return;
    }
    await validateAndPreviewWallpaper(value, signal);
  }

  async function onLocalFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) await applyLocalFile(file);
  }

  async function applyLocalFile(file: File): Promise<void> {
    if (savingWallpaper.value) return;
    const signal = startWallpaperChoice();

    if (
      !file.type.startsWith('image/') &&
      !(file.type === '' && /\.(jpe?g|png|webp|gif|bmp|svg|avif)$/i.test(file.name))
    ) {
      showToast(t('settings.wallpaper.notImage'), { kind: 'error', key: 'wallpaper-error' });
      return;
    }
    if (file.size > MAX_LOCAL_WALLPAPER_BYTES) {
      showToast(t('settings.wallpaper.tooLarge'), { kind: 'error', key: 'wallpaper-error' });
      return;
    }

    const scope = boot?.scopeStorage.value;
    checkingWallpaper.value = true;
    let reference: string | null = null;
    try {
      const image = await prepareLocalWallpaper(file, signal);
      if (signal.aborted) return;
      checkingWallpaper.value = false;
      if (!image) {
        showToast(t('settings.wallpaper.loadFailed'), { kind: 'error', key: 'wallpaper-error' });
        return;
      }
      savingWallpaper.value = true;
      if (!scope) throw new Error('Wallpaper storage is unavailable');
      reference = await saveLocalWallpaper(scope, image);
      stageWallpaper(reference, reference);
    } catch {
      if (!signal.aborted)
        showToast(t('settings.wallpaper.saveFailed'), { kind: 'error', key: 'wallpaper-error' });
      if (scope && reference) await removeLocalWallpaper(scope, reference).catch(() => {});
    } finally {
      if (!signal.aborted) {
        checkingWallpaper.value = false;
        savingWallpaper.value = false;
      }
    }
  }

  async function uploadWallpaper(): Promise<void> {
    if (
      savingWallpaper.value ||
      checkingWallpaper.value ||
      !isAuthenticated() ||
      !canUploadWallpaper.value
    )
      return;
    const signal = startWallpaperChoice();
    const scope = boot?.scopeStorage.value;
    const source = settings.backgroundImage;
    savingWallpaper.value = true;
    try {
      if (!scope) throw new Error('Wallpaper storage is unavailable');
      const image = await readLocalWallpaper(scope, source);
      if (signal.aborted) return;
      if (!image || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(image.type)) {
        showToast(t('settings.wallpaper.cloud.unsupported'), {
          kind: 'error',
          key: 'wallpaper-error',
        });
        return;
      }
      if (image.size > 5 * 1024 * 1024) {
        showToast(t('settings.wallpaper.cloud.tooLarge'), {
          kind: 'error',
          key: 'wallpaper-error',
        });
        return;
      }
      await settings.queueCloudWallpaperMutation(async () => {
        if (signal.aborted || boot?.scopeStorage.value !== scope) return;
        const result = await studioApi.user.uploadBackground(image, signal);
        if (signal.aborted) return;
        if (!isCloudWallpaper(result.reference))
          throw new Error('Invalid cloud wallpaper reference');
        await cacheCloudWallpaper(scope, result.reference, image).catch(() => {});
        if ((await saveWallpaper(result.reference, signal, true)) && !signal.aborted) {
          pendingWallpaper.value = null;
          pendingLocalReference = null;
          showToast(t('settings.wallpaper.cloud.saved'), { kind: 'success', key: 'cloud-message' });
        }
      });
    } catch {
      if (!signal.aborted)
        showToast(t('settings.wallpaper.cloud.failed'), { kind: 'error', key: 'wallpaper-error' });
    } finally {
      if (!signal.aborted) savingWallpaper.value = false;
    }
  }

  async function removeCloudWallpaper(): Promise<boolean> {
    const selected = confirmCloudRemoval.value;
    if (savingWallpaper.value || !isAuthenticated() || !selected || !isCloudWallpaper(selected))
      return false;
    const signal = startWallpaperChoice();
    const scope = boot?.scopeStorage.value;
    savingWallpaper.value = true;
    try {
      return await settings.queueCloudWallpaperMutation(async () => {
        if (signal.aborted || boot?.scopeStorage.value !== scope) return false;
        await studioApi.user.deleteBackground(selected.slice('cloud-wallpaper:'.length), signal);
        if (signal.aborted) return false;
        if (await saveWallpaper(DEFAULT_WALLPAPER, signal, true)) {
          pendingWallpaper.value = null;
          pendingLocalReference = null;
          if (!signal.aborted)
            showToast(t('settings.wallpaper.cloud.removed'), {
              kind: 'success',
              key: 'cloud-message',
            });
          return !signal.aborted;
        }
        return false;
      });
    } catch (error) {
      if (signal.aborted) return false;
      if (error instanceof ApiError && error.status === 409) {
        await settings.pullRemote();
        if (!signal.aborted)
          showToast(t('settings.wallpaper.cloud.conflict'), {
            kind: 'error',
            key: 'wallpaper-error',
          });
      } else {
        showToast(t('settings.wallpaper.cloud.failed'), { kind: 'error', key: 'wallpaper-error' });
      }
      return false;
    } finally {
      if (!signal.aborted) savingWallpaper.value = false;
    }
  }

  async function retryCurrentWallpaper(): Promise<void> {
    if (cloudWallpaper.value && isAuthenticated()) await settings.pullRemote();
    await retryWallpaper();
  }

  return {
    folderStorageKey,
    wallpaperUrl,
    customUrl,
    catalogOpen,
    checkingWallpaper,
    savingWallpaper,
    pendingWallpaper,
    confirmCloudRemoval,
    canUploadWallpaper,
    cloudWallpaper,
    uploadWallpaper,
    removeCloudWallpaper,
    applyWallpaperPreview,
    cancelWallpaperPreview,
    chooseBuiltin,
    onLocalFile,
    applyLocalFile,
    applyCustomUrl,
    validateAndPreviewWallpaper,
    startWallpaperChoice,
  };
}
