import { defineAsyncComponent, defineComponent, h, shallowRef, type Component } from 'vue';
import AppContentState from '@/shared/ui/AppContentState.vue';
import { defaultT as t } from '@/i18n';

export function lazyPreview(loader: () => Promise<{ default: Component }>) {
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs }) {
      function create(): Component {
        return defineAsyncComponent({
          loader,
          loadingComponent: () =>
            h(AppContentState, { kind: 'loading', label: t('preview.loading') }),
          errorComponent: defineComponent({
            inheritAttrs: false,
            setup: () => () =>
              h(AppContentState, {
                kind: 'error',
                label: t('preview.moduleError'),
                actionLabel: t('preview.retry'),
                onAction: () => {
                  viewer.value = create();
                },
              }),
          }),
        });
      }
      const viewer = shallowRef(create());
      return () => h(viewer.value, { ...attrs });
    },
  });
}
