<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { DesktopItem } from '@/types/desktop'
import { checkLinkUrl } from '../utils/urlPolicy'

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
  draft?: Pick<DesktopItem, 'title' | 'url'>
  t: (key: string, params?: Record<string, string | number>) => string
  /** Returned by the store when the URL already exists. */
  duplicate?: DesktopItem | null
}>()

const emit = defineEmits<{
  (event: 'submit', value: { title: string; url?: string }): void
  (event: 'cancel'): void
}>()

const isFolder = computed(() => props.mode === 'add-folder' || props.item?.type === 'folder')
const title = ref(props.item?.title ?? props.draft?.title ?? '')
const url = ref(props.item?.url ?? props.draft?.url ?? '')
const titleError = ref('')
const urlError = ref('')
const titleInput = ref<HTMLInputElement | null>(null)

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
  <div class="fixed inset-0 z-[300] flex items-center justify-center p-4">
    <div class="absolute inset-0 animate-fadeIn bg-black/20 backdrop-blur-[2px]" @click="emit('cancel')" />

    <div
      class="animate-scaleIn relative w-full max-w-[384px] rounded-[1.5rem] border border-white/10 bg-black/30 p-6 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl md:rounded-[2rem]"
      role="dialog"
      aria-modal="true"
      :aria-label="heading"
      @keydown.esc="emit('cancel')"
    >
      <h2 class="mb-5 text-[15px] font-semibold text-white">{{ heading }}</h2>

      <label class="mb-1 block text-[12px] text-white/50" for="item-title">{{ t('desktop.itemTitle') }}</label>
      <input
        id="item-title"
        ref="titleInput"
        v-model="title"
        type="text"
        class="mb-1 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[15px] text-white shadow-inner transition-colors placeholder:text-white/40 hover:border-white/30 focus:border-white/50 focus:outline-none"
        autocomplete="off"
        @keydown.enter.prevent="submit"
      />
      <p v-if="titleError" class="mb-2 text-[12px] text-red-400">{{ titleError }}</p>
      <div v-else class="mb-3" />

      <template v-if="!isFolder">
        <label class="mb-1 block text-[12px] text-white/50" for="item-url">{{ t('desktop.itemUrl') }}</label>
        <input
          id="item-url"
          v-model="url"
          type="text"
          class="mb-1 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-[15px] text-white shadow-inner transition-colors placeholder:text-white/40 hover:border-white/30 focus:border-white/50 focus:outline-none"
          :placeholder="`https://example.com`"
          autocomplete="off"
          spellcheck="false"
          @keydown.enter.prevent="submit"
        />
        <p v-if="urlError" class="mb-3 text-[12px] text-red-400">{{ urlError }}</p>
        <p v-else class="mb-3 text-[11px] text-white/30">{{ t('desktop.itemUrlHint') }}</p>
      </template>

      <div class="mt-2 flex gap-2">
        <button
          type="button"
          class="flex-1 rounded-xl border border-white/20 bg-white/10 py-3 text-[13px] font-bold text-white shadow-lg transition-colors hover:bg-white/20"
          @click="submit"
        >
          {{ mode === 'edit' ? t('desktop.save') : t('desktop.add') }}
        </button>
        <button
          type="button"
          class="rounded-xl border border-white/10 px-4 py-3 text-[13px] text-white/60 transition-colors hover:bg-white/[0.08]"
          @click="emit('cancel')"
        >
          {{ t('common.cancel') }}
        </button>
      </div>
    </div>
  </div>
</template>
