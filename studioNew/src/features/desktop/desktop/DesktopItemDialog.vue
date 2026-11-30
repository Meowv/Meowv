<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { checkLinkUrl } from '../utils/urlPolicy'
import StudioModal from '@/shared/components/StudioModal.vue'

/**
 * Add / edit dialog for links and folders.
 *
 * Deliberately small: the original had a rich `AddItemModal` with icon picking and a site library,
 * which belongs with the Explore/preset phase. What Phase 2 needs is a *real* create/edit path so
 * the CRUD surface can be exercised end to end, with the same modal chrome as the original
 * (`tokens.md` §6: `bg-black/30 backdrop-blur-xl border-white/10 rounded-[2rem]`,
 * `shadow-[0_30px_80px_rgba(0,0,0,0.55)]`).
 */

const props = defineProps<{
  mode: 'add-link' | 'add-folder' | 'edit'
  item?: DesktopItem | null
  t: (key: string, params?: Record<string, string | number>) => string
  /** Returned by the store when the URL already exists. */
  duplicate?: DesktopItem | null
}>()

const emit = defineEmits<{
  (event: 'submit', value: { title: string; url?: string }): void
  (event: 'cancel'): void
}>()

const isFolder = computed(() => props.mode === 'add-folder' || props.item?.type === 'folder')
const title = ref(props.item?.title ?? '')
const url = ref(props.item?.url ?? '')
const titleError = ref('')
const urlError = ref('')
const titleInput = ref<HTMLInputElement | null>(null)

/** Unsaved edits disable the modal's implicit close paths (Esc, backdrop, chrome). */
const dirty = computed(() =>
  title.value !== (props.item?.title ?? '') || url.value !== (props.item?.url ?? ''),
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
  })
}

onMounted(() => {
  void nextTick(() => titleInput.value?.focus())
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
    <div class="h-full overflow-y-auto p-6 window-content sm:p-8">
      <label class="studio-section-label" for="item-title">{{ t('desktop.itemTitle') }}</label>
      <input
        id="item-title"
        ref="titleInput"
        v-model="title"
        type="text"
        class="studio-input mb-1"
        autocomplete="off"
        @keydown.enter.prevent="submit"
      />
      <p v-if="titleError" class="mb-2 text-[12px] text-red-400">{{ titleError }}</p>
      <div v-else class="mb-3" />

      <template v-if="!isFolder">
        <label class="studio-section-label" for="item-url">{{ t('desktop.itemUrl') }}</label>
        <input
          id="item-url"
          v-model="url"
          type="text"
          class="studio-input mb-1"
          :placeholder="`https://example.com`"
          autocomplete="off"
          spellcheck="false"
          @keydown.enter.prevent="submit"
        />
        <p v-if="urlError" class="mb-3 text-[12px] text-red-400">{{ urlError }}</p>
        <p v-else class="mb-3 text-[11px] text-white/30">{{ t('desktop.itemUrlHint') }}</p>
      </template>

      <p v-if="dirty" class="mt-4 text-[11px] text-amber-200/80">{{ t('desktop.unsavedHint') }}</p>

      <div class="mt-6 flex gap-3">
        <button
          type="button"
          class="studio-primary-button flex-1"
          @click="submit"
        >
          {{ mode === 'edit' ? t('desktop.save') : t('desktop.add') }}
        </button>
        <button
          type="button"
          class="studio-secondary-button min-w-24"
          @click="emit('cancel')"
        >
          {{ t('common.cancel') }}
        </button>
      </div>
    </div>
  </StudioModal>
</template>
