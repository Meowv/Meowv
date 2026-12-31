<script setup lang="ts">
import { defaultT, type Translate } from '@/i18n';
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { isWindowCommandMenuTarget } from '@/shared/windows/commands';
import { NOTE_LIMITS } from '@/domain/note';
import { useNotesStore } from '../store';
import { NOTE_TEXT_ACTIONS, type NoteTextStyleAction } from '../services/text-style';

const props = defineProps<{ id: string; t: Translate }>();
const emit = defineEmits<{ preview: [] }>();
const notes = useNotesStore();
const root = ref<HTMLElement>();
const textarea = ref<HTMLTextAreaElement>();
const failure = ref('');
const processing = ref(false);
const queue: File[] = [];
let mounted = true;
const composing = ref(false);
const model = computed({ get: () => notes.find(props.id)?.content ?? '', set: update });

function update(content: string) {
  try {
    notes.updateContent(props.id, content);
    failure.value = '';
  } catch (error) {
    failure.value = error instanceof Error ? error.message : props.t('notes.saveFailed');
  }
}

function replace(next: { text: string; selectionStart: number; selectionEnd: number }) {
  update(next.text);
  void nextTick(() => {
    textarea.value?.focus({ preventScroll: true });
    textarea.value?.setSelectionRange(next.selectionStart, next.selectionEnd);
  });
}

function format(action: NoteTextStyleAction) {
  const field = textarea.value;
  if (field && !composing.value)
    replace(action.apply(field.value, field.selectionStart, field.selectionEnd));
}

function keydown(event: KeyboardEvent) {
  if (event.isComposing || composing.value) return;
  if (event.key === 'Escape') {
    if (!processing.value) emit('preview');
    event.stopPropagation();
    event.preventDefault();
    return;
  }
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const action = NOTE_TEXT_ACTIONS.find(
    (item) =>
      item.shortcut?.key === event.key.toLowerCase() && !!item.shortcut.shift === event.shiftKey,
  );
  if (!action) return;
  event.preventDefault();
  event.stopPropagation();
  format(action);
}

function outside(event: PointerEvent) {
  if (
    !composing.value &&
    !processing.value &&
    event.target instanceof Node &&
    !isWindowCommandMenuTarget(event.target, root.value) &&
    !root.value?.contains(event.target)
  )
    emit('preview');
}

async function paste(event: ClipboardEvent) {
  const files = [...(event.clipboardData?.files ?? [])].filter((file) =>
    file.type.startsWith('image/'),
  );
  if (!files.length) return;
  event.preventDefault();
  const capacity =
    NOTE_LIMITS.attachments -
    notes.attachmentsFor(props.id).length -
    queue.length -
    Number(processing.value);
  queue.push(...files.slice(0, Math.max(0, capacity)));
  if (files.length > capacity) failure.value = defaultT('notes.imageLimit');
  if (processing.value || !queue.length) return;
  processing.value = true;
  try {
    const { compressPastedImage } = await import('../services/compress-image');
    while (mounted && queue.length) {
      try {
        const blob = await compressPastedImage(queue.shift()!);
        const field = textarea.value;
        if (!mounted || !field) return;
        const id = crypto.randomUUID();
        const before = field.value.slice(0, field.selectionStart);
        const after = field.value.slice(field.selectionEnd);
        const image = `${before && !before.endsWith('\n') ? '\n' : ''}![](attachment:${id})\n`;
        notes.updateContent(props.id, before + image + after, {
          id,
          noteId: props.id,
          blob,
          mimeType: blob.type,
          size: blob.size,
          createdAt: Date.now(),
        });
        await nextTick();
        field.setSelectionRange(before.length + image.length, before.length + image.length);
      } catch (error) {
        failure.value = error instanceof Error ? error.message : props.t('notes.imageFailed');
      }
    }
  } catch {
    failure.value = props.t('notes.imageFailed');
  } finally {
    processing.value = false;
  }
}

onMounted(() => {
  textarea.value?.focus({ preventScroll: true });
  document.addEventListener('pointerdown', outside, true);
});
onBeforeUnmount(() => {
  mounted = false;
  document.removeEventListener('pointerdown', outside, true);
  void notes.save(props.id).catch(() => undefined);
});
</script>

<template>
  <div ref="root" class="note-editor" data-no-drag>
    <div class="note-format" :aria-label="t('notes.format')">
      <button
        v-for="action in NOTE_TEXT_ACTIONS"
        :key="action.title"
        type="button"
        class="meowv-os-control-glow"
        :title="action.title"
        :aria-label="action.title"
        @mousedown.prevent
        @click="format(action)"
      >
        {{ action.label }}
      </button>
    </div>
    <textarea
      ref="textarea"
      v-model="model"
      :placeholder="t('notes.placeholder')"
      :aria-label="t('notes.edit')"
      spellcheck="false"
      @compositionstart="composing = true"
      @compositionend="composing = false"
      @keydown="keydown"
      @paste="paste"
    ></textarea>
    <p v-if="failure || processing" class="note-feedback" role="status">
      {{ failure || t('notes.imageProcessing') }}
    </p>
  </div>
</template>
