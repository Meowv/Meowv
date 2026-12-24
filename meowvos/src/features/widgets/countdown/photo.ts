import { inject, ref, watch } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';

export const photoKey = (id: string) => 'countdown:photo:' + id;
export function useCountdownPhoto(id: () => string | undefined) {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const photo = ref('');
  watch(
    [id, () => boot?.scopeStorage.value],
    async ([key, storage], _, cleanup) => {
      photo.value = '';
      if (!key || !storage || !/^[a-f0-9-]{36}$/.test(key)) return;
      let active = true;
      cleanup(() => {
        active = false;
      });
      const data = await storage.get(photoKey(key)).catch(() => null);
      if (active && data && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(data))
        photo.value = data;
    },
    { immediate: true },
  );
  return photo;
}
export async function thumbnail(file: File) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error('image');
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 640 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    image.close();
  }
}
