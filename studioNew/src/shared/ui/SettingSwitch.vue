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
    class="studio-control-glow flex w-full items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-left text-sm text-white/90 hover:bg-white/[0.07] focus-visible:bg-white/10 disabled:opacity-45"
    @click="emit('change', !checked)"
  >
    <span>{{ label }}</span>
    <span
      aria-hidden="true"
      class="relative h-5 w-9 shrink-0 rounded-full transition-colors motion-reduce:transition-none"
      :class="checked ? 'bg-[var(--accent)]' : 'bg-white/20'"
    >
      <span
        class="absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none"
        :class="{ 'translate-x-4': checked }"
      />
    </span>
  </button>
</template>
