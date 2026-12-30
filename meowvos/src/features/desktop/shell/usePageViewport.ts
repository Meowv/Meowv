import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';

/**
 * 分页视口的实测尺寸与「当前页是否纵向溢出」。
 *
 * 分页步长必须来自真正裁剪轨道的容器：`window.innerHeight` 含菜单栏、
 * 安全区与 Dock 让位，纵向分页会累计空白或错位。网格计算仍使用窗口视口。
 */

interface PageViewportOptions {
  area: Ref<HTMLElement | null>;
  currentPage: () => number;
  /** 布局或页数变化时重新测量溢出状态。 */
  layoutVersion: () => unknown;
}

export function usePageViewport({ area, currentPage, layoutVersion }: PageViewportOptions) {
  const pageViewport = ref({ width: 0, height: 0 });
  /** 当前页内容高于可视区：纵向模式下触摸与滚轮优先原生滚动。 */
  const pageOverflow = ref(false);
  let viewportObserver: ResizeObserver | undefined;
  let contentObserver: ResizeObserver | undefined;

  function currentSection(): HTMLElement | null {
    return area.value?.querySelector<HTMLElement>(`[data-page-drop="${currentPage()}"]`) ?? null;
  }

  function measureOverflow(): void {
    const section = currentSection();
    pageOverflow.value = !!section && section.scrollHeight - section.clientHeight > 1;
  }

  function measure(): void {
    const element = area.value;
    if (element) {
      const { clientWidth: width, clientHeight: height } = element;
      // 首帧或隐藏状态下尺寸为 0：保留上一次的有效值，不以 0 步长结算。
      if (
        width > 0 &&
        height > 0 &&
        (width !== pageViewport.value.width || height !== pageViewport.value.height)
      ) {
        pageViewport.value = { width, height };
      }
    }
    measureOverflow();
  }

  function observeContent(): void {
    if (!contentObserver) return;
    contentObserver.disconnect();
    const section = currentSection();
    if (section) contentObserver.observe(section);
    const grid = section?.querySelector('[data-drag-grid]');
    if (grid) contentObserver.observe(grid);
  }

  onMounted(() => {
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    viewportObserver = new ResizeObserver(() => measure());
    contentObserver = new ResizeObserver(() => measureOverflow());
    if (area.value) viewportObserver.observe(area.value);
    observeContent();
  });

  watch(currentPage, () => {
    measureOverflow();
    observeContent();
  });

  watch(
    layoutVersion,
    () => {
      measureOverflow();
      observeContent();
    },
    { flush: 'post' },
  );

  onBeforeUnmount(() => {
    viewportObserver?.disconnect();
    contentObserver?.disconnect();
    viewportObserver = undefined;
    contentObserver = undefined;
  });

  return { pageViewport, pageOverflow, measure };
}
