import { ref, onScopeDispose } from 'vue';
export function useAppearance() {
  const theme = ref<'light' | 'dark'>('light');
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  function sync() {
    const choice = document.documentElement.dataset.meowvOsAppearance;
    theme.value = choice === 'dark' || (choice !== 'light' && media?.matches) ? 'dark' : 'light';
  }
  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-meowv-os-appearance'],
  });
  media?.addEventListener('change', sync);
  sync();
  onScopeDispose(() => {
    observer.disconnect();
    media?.removeEventListener('change', sync);
  });
  return theme;
}
