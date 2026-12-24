<script setup lang="ts">
import { useAuthStore, useAvatarBlobUrl } from '@/features/account';
import { defaultT as t } from '@/i18n';
import { UiIcon } from '@/shared/icons';

defineProps<{ openProfile: () => void }>();
const auth = useAuthStore();
const { blobUrl } = useAvatarBlobUrl();
</script>
<template>
  <button
    v-if="auth.isVerified"
    type="button"
    class="meowv-os-control-glow grid size-8 place-items-center rounded-full"
    :title="t('profile.title')"
    :aria-label="t('profile.title')"
    @click.stop="openProfile"
  >
    <img v-if="blobUrl" :src="blobUrl" class="size-6 rounded-full object-cover" alt="" />
    <UiIcon v-else name="user" :size="20" />
  </button>
</template>
