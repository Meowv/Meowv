<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Translate } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import type { shortcutGroups } from '@/i18n/guideChapters';

type GroupId = (typeof shortcutGroups)[number][0];
const icons: Record<GroupId, UiIconName> = {
  desktop: 'desktop',
  apps: 'apps',
  preview: 'files',
  notes: 'notebook',
  tools: 'wrench',
  calculator: 'calculator',
  clock: 'clock',
  chat: 'messages',
};
const { groups, t, filtered } = defineProps<{
  groups: readonly {
    id: GroupId;
    label: string;
    items: readonly (readonly [string, string, string])[];
  }[];
  t: Translate;
  filtered: boolean;
}>();
defineEmits<{ open: [id: string]; showAll: [] }>();
const active = ref<GroupId>();
const visible = computed(() => groups.filter((g) => !active.value || g.id === active.value));
</script>
<template>
  <div class="shortcuts">
    <p>{{ t('guide.shortcutHint') }}</p>
    <div
      class="filters"
      role="group"
      :aria-label="t('guide.tipCount', { n: groups.reduce((n, g) => n + g.items.length, 0) })"
    >
      <button
        type="button"
        :aria-pressed="!active && !filtered"
        @click="
          active = undefined;
          if (filtered) $emit('showAll');
        "
      >
        {{ t('guide.allTips') }}
      </button>
      <button
        v-for="group in groups"
        :key="group.id"
        type="button"
        :aria-pressed="active === group.id"
        @click="active = active === group.id ? undefined : group.id"
      >
        {{ group.label }}
      </button>
    </div>
    <article v-for="group in visible" :key="group.id">
      <header>
        <UiIcon :name="icons[group.id]" :size="18" /><strong>{{ group.label }}</strong>
        <small>{{ t('guide.tipCount', { n: group.items.length }) }}</small>
        <button
          v-if="group.id !== 'desktop'"
          :aria-label="t('guide.tryApp', { app: group.label })"
          @click="$emit('open', group.id)"
        >
          {{ t('guide.open') }}<UiIcon name="open-external" :size="14" />
        </button>
      </header>
      <div class="tip" v-for="[name, keys, description] in group.items" :key="name">
        <strong>{{ name }}</strong><kbd>{{ keys }}</kbd>
        <p>{{ description }}</p>
      </div>
    </article>
  </div>
</template>
<style scoped>
.shortcuts {
  container-type: inline-size;
}
p,
small {
  color: var(--text-secondary);
  line-height: 1.65;
}
.filters,
header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.filters {
  margin: 14px 0;
}
.shortcuts .filters button {
  padding: 6px 11px;
  min-height: 32px;
  border-radius: 99px;
  background: var(--meowv-os-control);
  font-size: 13px;
}
.shortcuts header button:hover {
  background: var(--meowv-os-hover);
}
.shortcuts button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.shortcuts .filters button:hover {
  background: var(--meowv-os-hover);
}
.shortcuts .filters button[aria-pressed='true'] {
  background: var(--accent);
  color: var(--meowv-os-accent-ink);
}
article {
  background: var(--tile);
  border: 1px solid var(--line);
  border-radius: 16px;
  padding: 0 18px;
  margin: 14px 0;
}
header {
  gap: 9px;
  min-height: 50px;
}
header strong {
  font-size: 16px;
}
.shortcuts header button {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
  border-radius: var(--radius-control);
  min-height: 36px;
  margin-left: auto;
  font-size: 13px;
  gap: 6px;
  padding: 6px;
}
.tip {
  border-top: 1px solid var(--line);
  padding: 14px 0;
  display: grid;
  align-items: center;
  grid-template-columns: 1fr auto;
  gap: 4px 18px;
}
.tip p {
  font-size: 13px;
  grid-column: 1;
}
kbd {
  grid-column: 2;
  grid-row: 1/3;
  border-radius: 7px;
  background: var(--meowv-os-raised);
  border: 1px solid var(--line);
  box-shadow: 0 2px 0 var(--line);
  font: 600 13px/1.5 system-ui;
  padding: 4px 9px;
}
@container (max-width:490px) {
  article {
    padding: 0 12px;
  }
  .tip {
    display: flex;
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }
  .shortcuts .filters button {
    min-height: 40px;
  }
  header small {
    display: none;
  }
}
</style>
