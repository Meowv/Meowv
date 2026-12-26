<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import MeowvOSModal from '@/shared/ui/MeowvOSModal.vue';
import { dismissToastKey, showToast } from '@/shared/composables/useToast';
import { meowvOSApi } from '@/core/api';
import type { DesktopItem } from '@/domain/desktop';
import { prepareLinkUrl } from '@/shared/urlPolicy';
import { DEFAULT_ACCENT_COLOR } from '@/shared/theme';
import DesktopIcon from './DesktopIcon.vue';

type IconMode = 'auto' | 'emoji' | 'url';

const LINK_URL_TOAST = 'desktop-link-url';
const LINK_ICON_TOAST = 'desktop-link-icon';

const props = defineProps<{
  item?: DesktopItem;
  duplicate: DesktopItem | null;
  faviconBaseUrl: string;
  t: (key: string, params?: Record<string, string | number>) => string;
}>();
const emit = defineEmits<{
  submit: [value: { title: string; url: string; icon: string }];
  clearError: [];
  cancel: [];
}>();

const url = ref(props.item?.url ?? '');
const urlInput = ref<HTMLInputElement | null>(null);
const urlTouched = ref(false);
const validUrl = computed(() => prepareLinkUrl(url.value));
const hostname = computed(() => (validUrl.value ? new URL(validUrl.value).hostname : ''));
const automaticTitle = ref('');
const manualTitle = ref<string | null>(props.item?.title ?? null);
const title = computed({
  get: () => manualTitle.value ?? (automaticTitle.value || hostname.value),
  set: (value) => {
    manualTitle.value = value;
  },
});
const resolvedTitle = computed(() => title.value.trim() || automaticTitle.value || hostname.value);
const icon = ref(props.item?.icon ?? '');
const iconMode = ref<IconMode>(
  icon.value ? (/^https?:\/\//i.test(icon.value) ? 'url' : 'emoji') : 'auto',
);
const iconDraft = ref(icon.value);
const iconError = ref('');
const checkingIcon = ref(false);
const iconInvalid = ref(false);
const iconButton = ref<HTMLButtonElement | null>(null);
const iconInput = ref<HTMLInputElement | null>(null);
const iconPanel = ref<HTMLElement | null>(null);
const iconOpen = ref(false);
const accentColor = ref('');
const previewIconColor = computed(() => props.item?.iconColor || accentColor.value || undefined);
const preview = computed<DesktopItem>(() => ({
  id: 'link-preview',
  type: 'link',
  title: resolvedTitle.value,
  url: validUrl.value ?? undefined,
  icon: icon.value,
  iconColor: previewIconColor.value,
}));
const urlInvalid = computed(() =>
  Boolean(props.duplicate || (urlTouched.value && !validUrl.value)),
);

function reportDuplicate(item: DesktopItem): void {
  showToast(props.t('desktop.duplicate', { title: item.title }), {
    kind: 'warning',
    key: LINK_URL_TOAST,
  });
}

watch(
  () => props.duplicate,
  (item) => {
    if (item) reportDuplicate(item);
  },
);

function onUrlInput(): void {
  dismissToastKey(LINK_URL_TOAST);
  emit('clearError');
}

function validateUrl(): void {
  urlTouched.value = true;
  if (url.value.trim() && !validUrl.value) {
    showToast(props.t('desktop.urlInvalid'), { kind: 'warning', key: LINK_URL_TOAST });
  }
}

function catalogHost(value: string): string {
  const url = prepareLinkUrl(value);
  return url ? new URL(url).hostname.replace(/^www\./i, '') : '';
}

watch(
  hostname,
  (host, _, onCleanup) => {
    automaticTitle.value = '';
    if (!host.includes('.') || manualTitle.value !== null) return;
    const key = host.replace(/^www\./i, '');
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const delay = setTimeout(async () => {
      timeout = setTimeout(() => controller.abort(), 3000);
      try {
        const { results } = await meowvOSApi.catalog.search(key, 20, controller.signal);
        if (controller.signal.aborted) return;
        const match = results.find((site) => catalogHost(site.url) === key);
        automaticTitle.value = match?.title.trim() ?? '';
      } catch {
        // 目录未命中或暂不可用时继续使用域名。
      } finally {
        clearTimeout(timeout);
      }
    }, 220);
    onCleanup(() => {
      clearTimeout(delay);
      clearTimeout(timeout);
      controller.abort();
    });
  },
  { flush: 'sync' },
);

const emojiPattern =
  /^(?=.*[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3])[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3#*0-9\u{E0020}-\u{E007F}]+$/u;

function reportIconError(messageKey: string, kind: 'warning' | 'error'): void {
  iconInvalid.value = true;
  checkingIcon.value = false;
  iconError.value = props.t(messageKey);
  showToast(props.t(messageKey), { kind, key: LINK_ICON_TOAST });
}

watch([iconMode, iconDraft], ([mode, draft], _, onCleanup) => {
  checkingIcon.value = false;
  iconError.value = '';
  iconInvalid.value = false;
  dismissToastKey(LINK_ICON_TOAST);
  const value = draft.trim();
  if (mode === 'auto' || !value) return;

  if (mode === 'emoji' && emojiPattern.test(value)) {
    icon.value = value;
    return;
  }
  const source = mode === 'url' && /^https?:\/\//i.test(value) ? prepareLinkUrl(value) : null;
  if (!source) {
    iconInvalid.value = true;
    const key = mode === 'emoji' ? 'desktop.iconEmojiInvalid' : 'desktop.iconUrlInvalid';
    const timer = setTimeout(() => reportIconError(key, 'warning'), 350);
    onCleanup(() => clearTimeout(timer));
    return;
  }
  checkingIcon.value = true;
  const image = new Image();
  const timeout = setTimeout(() => {
    image.onload = image.onerror = null;
    image.removeAttribute('src');
    reportIconError('desktop.iconLoadFailed', 'error');
  }, 5000);
  image.referrerPolicy = 'no-referrer';
  image.onload = () => {
    clearTimeout(timeout);
    checkingIcon.value = false;
    icon.value = source;
  };
  image.onerror = () => {
    clearTimeout(timeout);
    reportIconError('desktop.iconLoadFailed', 'error');
  };
  image.src = source;
  onCleanup(() => {
    clearTimeout(timeout);
    image.onload = image.onerror = null;
    image.removeAttribute('src');
  });
});

function chooseIcon(mode: IconMode): void {
  if (iconMode.value !== mode) {
    iconMode.value = mode;
    iconDraft.value =
      (mode === 'url' && /^https?:\/\//i.test(icon.value)) ||
      (mode === 'emoji' && emojiPattern.test(icon.value))
        ? icon.value
        : '';
  }
  if (mode === 'auto') icon.value = '';
  else void nextTick(() => iconInput.value?.focus());
}

function toggleIcon(): void {
  iconOpen.value = !iconOpen.value;
  if (iconOpen.value)
    void nextTick(() => (iconInput.value ?? iconPanel.value?.querySelector('button'))?.focus());
}

function blockFileDrop(event: DragEvent): void {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'none';
}

function blockFilePaste(event: ClipboardEvent): void {
  const clipboard = event.clipboardData;
  if (clipboard?.files.length && !clipboard.getData('text/plain')) event.preventDefault();
}

function submit(): void {
  validateUrl();
  if (props.duplicate) {
    reportDuplicate(props.duplicate);
    urlInput.value?.focus();
    return;
  }
  if (!validUrl.value) {
    urlInput.value?.focus();
    return;
  }
  if (checkingIcon.value || iconInvalid.value) {
    iconOpen.value = true;
    void nextTick(() => iconInput.value?.focus());
    return;
  }
  emit('submit', { title: resolvedTitle.value, url: validUrl.value, icon: icon.value });
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key === 'Escape' && iconOpen.value) {
    event.preventDefault();
    iconOpen.value = false;
    iconButton.value?.focus();
  }
  if (
    event.key === 'Enter' &&
    event.target instanceof HTMLInputElement &&
    !iconPanel.value?.contains(event.target)
  ) {
    event.preventDefault();
    submit();
  }
}

onMounted(() => {
  accentColor.value =
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() ||
    DEFAULT_ACCENT_COLOR;
  void nextTick(() => urlInput.value?.focus());
});
onBeforeUnmount(() => {
  dismissToastKey(LINK_URL_TOAST);
  dismissToastKey(LINK_ICON_TOAST);
});
</script>

<template>
  <MeowvOSModal
    :title="t(item ? 'desktop.editLink' : 'desktop.addLink')"
    :close-label="t('common.close')"
    :max-width="420"
    :close-on-backdrop="false"
    :confirm-label="t(item ? 'desktop.save' : 'desktop.add')"
    :confirm-disabled="!validUrl || checkingIcon || Boolean(duplicate)"
    @close="emit('cancel')"
    @confirm="submit"
    @dragover="blockFileDrop"
    @drop="blockFileDrop"
    @paste="blockFilePaste"
  >
    <div
      class="meowv-os-scrollbar max-h-[calc(100dvh-7rem)] overflow-y-auto p-5 sm:p-6"
      @keydown="onKeydown"
    >
      <div class="mb-4 flex justify-center">
        <div class="relative">
          <DesktopIcon
            :item="preview"
            :favicon-base-url="faviconBaseUrl"
            preview
            hide-label
            inert
            aria-hidden="true"
          />
          <button
            ref="iconButton"
            type="button"
            class="group absolute top-0 left-1/2 flex size-14 -translate-x-1/2 cursor-pointer items-end justify-end rounded-[var(--radius-icon)] p-1 md:size-[60px]"
            :aria-label="t('desktop.editIcon')"
            :aria-expanded="iconOpen"
            aria-controls="desktop-link-icon-editor"
            @click="toggleIcon"
          >
            <span
              class="grid size-6 place-items-center rounded-full bg-[var(--meowv-os-image-badge)] text-[var(--meowv-os-on-image)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              :class="{ 'opacity-100!': iconOpen }"
            >
              <UiIcon name="edit" :size="12" />
            </span>
          </button>
        </div>
      </div>

      <Transition name="link-icon-editor">
        <div v-if="iconOpen" class="link-icon-editor">
          <div class="min-h-0 overflow-hidden">
            <div
              id="desktop-link-icon-editor"
              ref="iconPanel"
              role="group"
              :aria-label="t('desktop.editIcon')"
              class="mb-4 rounded-xl border border-transparent bg-[var(--meowv-os-tile)] p-2"
            >
              <div class="grid grid-cols-3 gap-1">
                <button
                  v-for="option in [
                    { mode: 'auto', key: 'desktop.iconAuto' },
                    { mode: 'emoji', key: 'desktop.iconEmoji' },
                    { mode: 'url', key: 'desktop.iconUrl' },
                  ] as const"
                  :key="option.mode"
                  type="button"
                  class="rounded-md px-1 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--meowv-os-hover)]"
                  :class="{
                    'bg-[var(--meowv-os-selected)] text-[var(--text)]!': iconMode === option.mode,
                  }"
                  :aria-pressed="iconMode === option.mode"
                  @click="chooseIcon(option.mode)"
                >
                  {{ t(option.key) }}
                </button>
              </div>
              <input
                v-if="iconMode !== 'auto'"
                ref="iconInput"
                v-model="iconDraft"
                type="text"
                class="meowv-os-input mt-2"
                :aria-label="t(iconMode === 'emoji' ? 'desktop.iconEmoji' : 'desktop.iconUrl')"
                :placeholder="iconMode === 'emoji' ? 'Aa' : 'https://…'"
                :aria-invalid="iconInvalid"
                :aria-describedby="iconError ? 'item-icon-error' : undefined"
                :inputmode="iconMode === 'url' ? 'url' : 'text'"
                :maxlength="iconMode === 'emoji' ? 32 : undefined"
                autocomplete="off"
                spellcheck="false"
              />
              <p v-if="checkingIcon" role="status">{{ t('common.loading') }}</p>
              <p v-if="iconError" id="item-icon-error" role="status">{{ iconError }}</p>
            </div>
          </div>
        </div>
      </Transition>

      <div class="space-y-3">
        <div>
          <label class="meowv-os-section-label ml-1" for="item-url">{{
            t('desktop.itemUrl')
          }}</label>
          <input
            id="item-url"
            ref="urlInput"
            v-model="url"
            type="text"
            inputmode="url"
            class="meowv-os-input min-h-[42px]"
            :placeholder="t('desktop.itemUrlHint')"
            :aria-invalid="urlInvalid"
            :aria-describedby="urlInvalid ? 'item-url-error' : undefined"
            autocomplete="off"
            spellcheck="false"
            @input="onUrlInput"
            @blur="validateUrl"
          />
          <p v-if="urlInvalid" id="item-url-error" role="status">
            {{
              duplicate
                ? t('desktop.duplicate', { title: duplicate.title })
                : t('desktop.urlInvalid')
            }}
          </p>
        </div>
        <div>
          <label class="meowv-os-section-label ml-1" for="item-title">{{
            t('desktop.itemTitle')
          }}</label>
          <input
            id="item-title"
            v-model="title"
            type="text"
            class="meowv-os-input min-h-[42px]"
            autocomplete="off"
          />
        </div>
      </div>
    </div>
  </MeowvOSModal>
</template>

<style scoped>
.link-icon-editor {
  display: grid;
  grid-template-rows: 1fr;
}

.link-icon-editor-enter-active,
.link-icon-editor-leave-active {
  transition:
    grid-template-rows 180ms var(--ease-out),
    opacity 180ms var(--ease-out);
}

.link-icon-editor-enter-from,
.link-icon-editor-leave-to {
  grid-template-rows: 0fr;
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .link-icon-editor-enter-active,
  .link-icon-editor-leave-active {
    transition: none;
  }
}
</style>
