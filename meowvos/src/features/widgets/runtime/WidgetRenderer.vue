<script lang="ts">
import { defineAsyncComponent, defineComponent, h, inject, type InjectionKey } from 'vue';
import { defaultT, type Translate } from '@/i18n';
import { WIDGET_REGISTRY } from '../registry';

const cardTranslator: InjectionKey<Translate> = Symbol('widget-card-translator');
function cardStatus(message: string, loading: boolean) {
  return defineComponent({
    inheritAttrs: false,
    setup() {
      const t = inject(cardTranslator, defaultT);
      return () =>
        h(
          'div',
          {
            class:
              'grid h-full place-content-center gap-2 px-3 text-center text-(length:--text-micro-size) text-[var(--text)]',
            role: 'status',
            'data-widget-card-status': loading ? 'loading' : 'error',
          },
          [
            loading
              ? h('span', {
                  class:
                    'mx-auto block size-4 animate-spin rounded-full border-2 border-transparent border-t-[var(--meowv-os-accent)] motion-reduce:animate-none',
                  'aria-hidden': 'true',
                })
              : null,
            h('span', t(message)),
          ],
        );
    },
  });
}

const cardLoading = cardStatus('widget.cardLoading', true);
const cardError = cardStatus('widget.cardLoadFailed', false);
const cards = new Map(
  WIDGET_REGISTRY.map(({ type, card }) => [
    type,
    defineAsyncComponent({
      loader: card,
      delay: 100,
      timeout: 15000,
      suspensible: false,
      loadingComponent: cardLoading,
      errorComponent: cardError,
    }),
  ]),
);
</script>

<script setup lang="ts">
import { computed, provide } from 'vue';
import type { DesktopItem } from '@/domain/desktop';
const props = defineProps<{
  item: DesktopItem;
  language: string;
  timeZone?: string;
  preview?: boolean;
  surface?: 'desktop' | 'center';
  t: Translate;
}>();
provide(cardTranslator, (key, params) => props.t(key, params));
const emit = defineEmits<{
  'open-detail': [item: DesktopItem];
  'open-url': [url: string];
  'open-app': [windowId: string, payload?: string];
  'note-action': [item: DesktopItem, action: 'change'];
}>();
function openApp(windowId: string, payload?: string) {
  emit('open-app', windowId, payload);
}
function noteAction(action: 'change') {
  emit('note-action', props.item, action);
}
const card = computed(() => props.item.widgetType && cards.get(props.item.widgetType));
</script>

<template>
  <div
    class="h-full w-full"
    :inert="preview ? true : undefined"
    :data-widget-body="item.widgetType"
  >
    <component
      :is="card"
      v-if="card"
      :item="item"
      :size="item.widgetSize ?? 'medium'"
      :language="language"
      :time-zone="timeZone"
      :preview="preview"
      :surface="surface"
      :t="t"
      @open-detail="emit('open-detail', item)"
      @note-action="noteAction"
      @open-url="emit('open-url', $event)"
      @open-app="openApp"
    />
    <div v-else class="flex h-full w-full items-center justify-center px-3 text-center">
      <span class="text-[10px] leading-snug text-[var(--meowv-os-danger)]">
        {{ t('widget.unknownType') }}: {{ item.widgetType ?? 'clock' }}
      </span>
    </div>
  </div>
</template>
