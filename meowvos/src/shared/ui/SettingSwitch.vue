<script setup lang="ts">
defineProps<{ label: string; checked: boolean; disabled?: boolean }>();
const emit = defineEmits<{ change: [checked: boolean] }>();
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :aria-label="label"
    :disabled="disabled"
    class="meowv-os-control-glow flex w-full items-center justify-between gap-4 min-h-[var(--control-size-touch)] rounded-[var(--radius-control)] px-3 py-2.5 text-left text-sm text-[var(--text)] hover:bg-[var(--meowv-os-hover)] disabled:opacity-45"
    @click="emit('change', !checked)"
  >
    <span>{{ label }}</span>
    <span
      aria-hidden="true"
      class="relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none"
      :class="checked ? 'bg-[var(--meowv-os-accent)]' : 'bg-[var(--meowv-os-control)]'"
    >
      <span
        class="absolute top-0.5 left-0.5 size-4 rounded-full shadow-sm transition-transform motion-reduce:transition-none"
        :class="
          checked ? 'translate-x-4 bg-[var(--meowv-os-accent-ink)]' : 'bg-[var(--text-muted)]'
        "
      />
    </span>
  </button>
</template>
