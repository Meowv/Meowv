import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { intlLocale } from '@/i18n';

export function useMenuBarClock(timeZone: () => string | undefined, language: () => string) {
  const now = ref(new Date());
  let timer: ReturnType<typeof setTimeout>;

  function refresh() {
    clearTimeout(timer);
    now.value = new Date();
    if (!document.hidden) timer = setTimeout(refresh, 60_000 - (now.value.getTime() % 60_000));
  }

  const dateFormat = computed(
    () =>
      new Intl.DateTimeFormat(intlLocale(language()), {
        month: 'long',
        day: 'numeric',
        timeZone: timeZone(),
      }),
  );
  const timeFormat = computed(
    () =>
      new Intl.DateTimeFormat(intlLocale(language()), {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: timeZone(),
      }),
  );
  onMounted(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh);
  });
  onBeforeUnmount(() => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', refresh);
  });

  return {
    date: computed(() => dateFormat.value.format(now.value)),
    time: computed(() => timeFormat.value.format(now.value)),
  };
}
