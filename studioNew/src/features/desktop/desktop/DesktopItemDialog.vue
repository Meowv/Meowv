<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { checkLinkUrl } from '../utils/urlPolicy'
import { getFaviconBaseUrl } from '@/features/providers'
import { useSiteIcon } from '@/features/providers/useSiteIcon'
import StudioModal from '@/shared/components/StudioModal.vue'

/**
 * 链接与文件夹的新增 / 编辑对话框。
 *
 * 模式切换按钮、72px 实时预览和表单节奏遵循参考实现 `AddItemModal.tsx`。
 */

type Mode = 'add-link' | 'add-folder' | 'edit'

const props = defineProps<{
  mode: Mode
  item?: DesktopItem | null
  t: (key: string, params?: Record<string, string | number>) => string
  /** URL 已存在时由 store 返回。 */
  duplicate?: DesktopItem | null
}>()

const emit = defineEmits<{
  (event: 'submit', value: { title: string; url?: string; icon?: string; mode: Mode }): void
  (event: 'cancel'): void
  (event: 'switch-to-widget'): void
}>()

const formMode = ref<Mode>(props.mode)
watch(() => props.mode, (mode) => { formMode.value = mode })
const isFolder = computed(() => formMode.value === 'add-folder' || props.item?.type === 'folder')
const title = ref(props.item?.title ?? '')
const url = ref(props.item?.url ?? '')
const icon = ref(props.item?.icon ?? '')
const titleError = ref('')
const urlError = ref('')
const titleInput = ref<HTMLInputElement | null>(null)
const urlInput = ref<HTMLInputElement | null>(null)

/** 有未保存修改时，禁用对话框的隐式关闭路径（Esc、遮罩、窗口按钮）。 */
const dirty = computed(() =>
  title.value !== (props.item?.title ?? '') ||
  url.value !== (props.item?.url ?? '') ||
  icon.value !== (props.item?.icon ?? ''),
)

const heading = computed(() => {
  if (props.mode === 'edit') return props.t('desktop.editItem')
  return isFolder.value ? props.t('desktop.addFolder') : props.t('desktop.addLink')
})

watch(
  () => props.duplicate,
  (duplicate) => {
    if (duplicate) {
      urlError.value = props.t('desktop.duplicate', { title: duplicate.title })
    }
  },
)

/** 预览通过桌面磁贴所用的同一 provider 解析 favicon。 */
function faviconBase(): string {
  try {
    return getFaviconBaseUrl()
  } catch {
    return ''
  }
}
const { icon: previewIcon, imageSrc: previewImage, onImageError } = useSiteIcon(
  () => ({ type: isFolder.value ? 'folder' : 'link', title: title.value || props.t(isFolder.value ? 'desktop.folder' : 'common.untitled'), url: url.value, icon: icon.value }),
  faviconBase,
)

function validate(): boolean {
  titleError.value = title.value.trim() === '' ? props.t('desktop.titleRequired') : ''
  if (!isFolder.value) {
    const check = checkLinkUrl(url.value.trim())
    urlError.value = check.ok ? '' : props.t('desktop.urlInvalid')
  } else {
    urlError.value = ''
  }
  return titleError.value === '' && urlError.value === ''
}

function submit(): void {
  if (!validate()) return
  emit('submit', {
    title: title.value.trim(),
    ...(isFolder.value ? {} : { url: url.value.trim() }),
    icon: icon.value.trim(),
    mode: formMode.value,
  })
}

function switchMode(mode: Mode): void {
  formMode.value = mode
  titleError.value = ''
  urlError.value = ''
  void nextTick(() => (mode === 'add-folder' ? titleInput : urlInput).value?.focus())
}

onMounted(() => {
  void nextTick(() => (props.mode === 'add-folder' ? titleInput : urlInput).value?.focus())
})
</script>

<template>
  <StudioModal
    :title="heading"
    :close-label="t('common.close')"
    :max-width="560"
    max-height="calc(100vh - 2rem)"
    :dirty="dirty"
    @close="emit('cancel')"
  >
    <div class="no-scrollbar h-full overflow-y-auto p-6 sm:p-8">
      <!-- 模式切换按钮，与参考新增对话框一致。 -->
      <div v-if="mode !== 'edit'" class="mb-6 flex justify-center">
        <div class="flex gap-1 rounded-full border border-white/10 bg-black/40 p-1 backdrop-blur-xl">
          <button
            type="button"
            class="whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold tracking-wide transition-all"
            :class="formMode === 'add-link' ? 'bg-white/20 text-white shadow-md' : 'text-white/50 hover:text-white/80'"
            @click="switchMode('add-link')"
          >🔗 {{ t('desktop.addLink') }}</button>
          <button
            type="button"
            class="whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold tracking-wide transition-all"
            :class="formMode === 'add-folder' ? 'bg-white/20 text-white shadow-md' : 'text-white/50 hover:text-white/80'"
            @click="switchMode('add-folder')"
          >📁 {{ t('desktop.addFolder') }}</button>
          <button
            type="button"
            class="whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-bold tracking-wide text-white/50 transition-all hover:text-white/80"
            @click="emit('switch-to-widget')"
          >🧩 {{ t('desktop.addWidget') }}</button>
        </div>
      </div>

      <!-- 实时图标预览：只显示图标，与桌面磁贴一致。 -->
      <div class="mb-6 flex flex-col items-center">
        <div class="mb-2 flex h-[72px] w-[72px] items-center justify-center overflow-hidden rounded-2xl">
          <span v-if="isFolder" class="text-3xl">📁</span>
          <img v-else-if="previewImage" :src="previewImage" alt="" class="h-full w-full object-cover" @error="onImageError" />
          <span v-else-if="previewIcon.kind === 'glyph'" class="text-3xl">{{ previewIcon.text }}</span>
          <span v-else class="flex h-full w-full items-center justify-center text-2xl font-bold text-white" :style="{ backgroundColor: previewIcon.color }">
            {{ previewIcon.text }}
          </span>
        </div>
        <span class="max-w-[150px] truncate text-[12px] font-medium text-white/60">
          {{ title || t(isFolder ? 'desktop.folder' : 'common.untitled') }}
        </span>
      </div>

      <div class="space-y-4">
        <div v-if="!isFolder">
          <label class="studio-section-label ml-1" for="item-url">{{ t('desktop.itemUrl') }}</label>
          <input
            id="item-url"
            ref="urlInput"
            v-model="url"
            type="url"
            class="studio-input !py-3.5"
            :placeholder="t('desktop.itemUrlHint')"
            autocomplete="off"
            spellcheck="false"
            @input="urlError = ''"
            @keydown.enter.prevent="submit"
          />
        </div>

        <div>
          <label class="studio-section-label ml-1" for="item-title">{{ t('desktop.itemTitle') }}</label>
          <input
            id="item-title"
            ref="titleInput"
            v-model="title"
            type="text"
            class="studio-input !py-3.5"
            autocomplete="off"
            @input="titleError = ''"
            @keydown.enter.prevent="submit"
          />
        </div>

        <div v-if="!isFolder">
          <label class="studio-section-label ml-1" for="item-icon">{{ t('desktop.itemIcon') }}</label>
          <input
            id="item-icon"
            v-model="icon"
            type="text"
            class="studio-input !py-3.5"
            placeholder="🎯 / https://..."
            autocomplete="off"
            spellcheck="false"
          />
        </div>

        <div
          v-if="titleError || urlError"
          role="alert"
          class="flex flex-col gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3"
        >
          <span class="text-[13px] font-medium text-amber-400">{{ titleError || urlError }}</span>
        </div>

        <p v-if="dirty" class="text-[11px] text-amber-200/80">{{ t('desktop.unsavedHint') }}</p>

        <button type="button" class="studio-primary-button w-full !py-3.5 !text-[14px]" @click="submit">
          {{ mode === 'edit' ? t('desktop.save') : t('desktop.add') }}
        </button>
      </div>
    </div>
  </StudioModal>
</template>
