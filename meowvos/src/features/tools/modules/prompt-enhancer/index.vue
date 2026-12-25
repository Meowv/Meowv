<script setup lang="ts">
import Online from '../../components/Online.vue';
defineOptions({ inheritAttrs: false });
defineProps<{ draft: Record<string, string> }>();
const emit = defineEmits<{ dirty: [boolean] }>();
</script>
<template><Online id="prompt-enhancer" :draft="draft" @dirty="emit('dirty', $event)" /></template>
