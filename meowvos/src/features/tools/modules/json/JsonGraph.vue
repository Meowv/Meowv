<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { isLosslessNumber, parse } from 'lossless-json';
import {
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconFocusCentered,
  IconMinus,
  IconPlus,
} from '@tabler/icons-vue';
import { uncomment } from '../../shared/json';
import { defaultT } from '@/i18n';

const t = defaultT;

const props = defineProps<{ source: string }>();

const GRAPH_NODE_LIMIT = 500;
const UPDATE_DELAY = 300;
const FIT_DELAY = 180;
const CARD_W = 250;
const COL_GAP = 90;
const HEADER_H = 34;
const ROW_H = 26;
const CARD_PAD = 8;
const ROW_GAP = 30;

interface GraphRow {
  key: string;
  display: string;
  kind: 'string' | 'number' | 'literal' | 'ref' | 'muted';
  targetId?: number;
}
interface GraphNode {
  id: number;
  title: string;
  isArray: boolean;
  rows: GraphRow[];
  depth: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
interface GraphEdge {
  key: string;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const rootElement = ref<HTMLDivElement | null>(null);
const stageElement = ref<HTMLDivElement | null>(null);
const state = ref<'empty' | 'invalid' | 'limit' | 'ready'>('empty');
const errorMessage = ref('');
const limitInfo = ref('');
const nodes = ref<GraphNode[]>([]);
const edges = ref<GraphEdge[]>([]);
const contentWidth = ref(0);
const contentHeight = ref(0);
const isFullscreen = ref(false);
const controlMessage = ref('');

const scale = ref(1);
const tx = ref(24);
const ty = ref(24);
let updateTimer: ReturnType<typeof setTimeout> | undefined;
let fitTimer: ReturnType<typeof setTimeout> | undefined;
let resizeObserver: ResizeObserver | null = null;
let dragging = false;
let dragPointerId: number | null = null;
let dragStartX = 0,
  dragStartY = 0,
  startTx = 0,
  startTy = 0;

const patternId = 'json-graph-grid';

const stageTransform = computed(() => `translate(${tx.value} ${ty.value}) scale(${scale.value})`);

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return value !== null && typeof value === 'object' && !isLosslessNumber(value);
}

function shortText(text: string, max: number): string {
  return text.length > max ? text.slice(0, max - 1) + '…' : text;
}

function scalarDisplay(value: unknown): { text: string; kind: GraphRow['kind'] } {
  if (value === null) return { text: 'null', kind: 'literal' };
  if (isLosslessNumber(value) || typeof value === 'number')
    return { text: String(value), kind: 'number' };
  if (typeof value === 'boolean') return { text: String(value), kind: 'literal' };
  if (typeof value === 'string') return { text: JSON.stringify(value), kind: 'string' };
  return { text: String(value), kind: 'muted' };
}

/** 构建节点与父子连线，限制节点上限防止超大 JSON 卡死界面。 */
function computeGraph(root: unknown) {
  let nextId = 0;
  let count = 0;
  let overflow = false;
  const list: GraphNode[] = [];
  const rawEdges: { from: number; row: number; to: number }[] = [];

  function visit(value: unknown, title: string, depth: number): number | undefined {
    if (!isContainer(value)) return undefined;
    if (count >= GRAPH_NODE_LIMIT) {
      overflow = true;
      return undefined;
    }
    const id = nextId++;
    count++;
    const node: GraphNode = {
      id,
      title: shortText(title, 28),
      isArray: Array.isArray(value),
      rows: [],
      depth,
      x: 0,
      y: 0,
      width: CARD_W,
      height: 0,
    };
    list.push(node);
    const entries = Object.entries(value);
    if (!entries.length) {
      node.rows.push({
        key: '',
        display: Array.isArray(value)
          ? t('tools.json.graphEmptyArray')
          : t('tools.json.graphEmptyObject'),
        kind: 'muted',
      });
      node.height = HEADER_H + ROW_H + CARD_PAD;
      return id;
    }
    for (const [key, child] of entries) {
      if (isContainer(child)) {
        const childId = visit(child, Array.isArray(value) ? `[${key}]` : key, depth + 1);
        if (childId !== undefined) {
          const rowIndex = node.rows.length;
          node.rows.push({
            key: shortText(key, 14),
            display: Array.isArray(child)
              ? `Array(${child.length})`
              : t('tools.json.graphObjectRef', { count: Object.keys(child).length }),
            kind: 'ref',
            targetId: childId,
          });
          rawEdges.push({ from: id, row: rowIndex, to: childId });
        } else {
          node.rows.push({ key: shortText(key, 14), display: '…', kind: 'muted' });
          break;
        }
      } else {
        const scalar = scalarDisplay(child);
        node.rows.push({
          key: shortText(key, 14),
          display: shortText(scalar.text, 24),
          kind: scalar.kind,
        });
      }
    }
    node.height = HEADER_H + node.rows.length * ROW_H + CARD_PAD;
    return id;
  }

  visit(root, '$', 0);
  if (overflow) return { overflow: true as const };

  const byDepth = new Map<number, GraphNode[]>();
  for (const node of list) {
    const arr = byDepth.get(node.depth) ?? [];
    arr.push(node);
    byDepth.set(node.depth, arr);
  }
  let maxColHeight = 0;
  for (const group of byDepth.values()) {
    let y = 0;
    for (const node of group) {
      node.y = y;
      y += node.height + ROW_GAP;
    }
    maxColHeight = Math.max(maxColHeight, y - ROW_GAP);
  }
  let maxDepth = 0;
  for (const node of list) {
    maxDepth = Math.max(maxDepth, node.depth);
    node.x = node.depth * (CARD_W + COL_GAP);
  }
  for (const group of byDepth.values()) {
    const groupHeight = group.reduce((sum, n) => sum + n.height, 0) + ROW_GAP * (group.length - 1);
    const offsetY = Math.max(0, (maxColHeight - groupHeight) / 2);
    for (const node of group) node.y += offsetY;
  }
  const nodeById = new Map(list.map((n) => [n.id, n]));
  const graphEdges: GraphEdge[] = rawEdges.map((edge) => {
    const parent = nodeById.get(edge.from)!;
    const child = nodeById.get(edge.to)!;
    const x1 = parent.x + parent.width;
    const y1 = parent.y + HEADER_H + edge.row * ROW_H + ROW_H / 2;
    const x2 = child.x;
    const y2 = child.y + HEADER_H / 2;
    const curve = Math.max(45, (x2 - x1) * 0.45);
    return {
      key: `${edge.from}:${edge.row}->${edge.to}`,
      d: `M ${x1} ${y1} C ${x1 + curve} ${y1}, ${x2 - curve} ${y2}, ${x2} ${y2}`,
      x1,
      y1,
      x2,
      y2,
    };
  });

  return {
    overflow: false as const,
    nodes: list,
    edges: graphEdges,
    width: (maxDepth + 1) * CARD_W + maxDepth * COL_GAP,
    height: maxColHeight,
  };
}

function fit(): void {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => {
    const el = stageElement.value;
    if (!el || state.value !== 'ready' || !contentWidth.value || !contentHeight.value) return;
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return;
    const nextScale = Math.min(
      1.15,
      Math.max(
        0.08,
        Math.min((width - 48) / contentWidth.value, (height - 48) / contentHeight.value),
      ),
    );
    scale.value = nextScale;
    tx.value = Math.round((width - contentWidth.value * nextScale) / 2);
    ty.value = Math.round((height - contentHeight.value * nextScale) / 2);
  }, FIT_DELAY);
}

function centerView(): void {
  scale.value = 1;
  fit();
}

function zoomBy(factor: number): void {
  const el = stageElement.value;
  if (!el) return;
  const { width, height } = el.getBoundingClientRect();
  const cx = width / 2,
    cy = height / 2;
  const next = Math.min(3, Math.max(0.08, scale.value * factor));
  const ratio = next / scale.value;
  tx.value = cx - (cx - tx.value) * ratio;
  ty.value = cy - (cy - ty.value) * ratio;
  scale.value = next;
}
function zoomIn() {
  zoomBy(1.2);
}
function zoomOut() {
  zoomBy(1 / 1.2);
}

function updateGraph(source: string): void {
  const trimmed = source.trim();
  if (!trimmed) {
    state.value = 'empty';
    nodes.value = [];
    edges.value = [];
    errorMessage.value = '';
    return;
  }
  let parsed: unknown;
  try {
    // 与编辑器一致的 JSONC 兼容解析
    parsed = parse(uncomment(trimmed));
  } catch (error) {
    state.value = 'invalid';
    nodes.value = [];
    edges.value = [];
    errorMessage.value =
      error instanceof Error ? error.message : t('tools.json.graphInvalidFallback');
    return;
  }
  const graph = computeGraph(parsed);
  if (graph.overflow) {
    state.value = 'limit';
    errorMessage.value = t('tools.json.graphLimitHint', { limit: GRAPH_NODE_LIMIT });
    return;
  }
  state.value = 'ready';
  nodes.value = graph.nodes;
  edges.value = graph.edges;
  contentWidth.value = graph.width;
  contentHeight.value = graph.height;
  clearTimeout(fitTimer);
  nextTick(fit);
}

function scheduleUpdate(source: string): void {
  clearTimeout(updateTimer);
  updateTimer = setTimeout(() => updateGraph(source), UPDATE_DELAY);
}

watch(
  () => props.source,
  (source) => scheduleUpdate(source),
);

function onWheel(e: WheelEvent) {
  const el = stageElement.value;
  if (!el || state.value !== 'ready') return;
  const rect = el.getBoundingClientRect();
  const cx = e.clientX - rect.left,
    cy = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.08 : 0.92;
  const next = Math.min(3, Math.max(0.08, scale.value * factor));
  const ratio = next / scale.value;
  tx.value = cx - (cx - tx.value) * ratio;
  ty.value = cy - (cy - ty.value) * ratio;
  scale.value = next;
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0 && e.button !== 1) return;
  dragging = true;
  dragPointerId = e.pointerId;
  dragStartX = e.clientX;
  dragStartY = e.clientY;
  startTx = tx.value;
  startTy = ty.value;
  (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
}
function onPointerMove(e: PointerEvent) {
  if (!dragging || e.pointerId !== dragPointerId) return;
  tx.value = startTx + (e.clientX - dragStartX);
  ty.value = startTy + (e.clientY - dragStartY);
}
function onPointerUp(e: PointerEvent) {
  if (e.pointerId !== dragPointerId) return;
  dragging = false;
  dragPointerId = null;
}

async function toggleFullscreen(): Promise<void> {
  const root = rootElement.value;
  if (!root || !document.fullscreenEnabled || !root.requestFullscreen) {
    controlMessage.value = t('tools.json.graphFullscreenUnsupported');
    return;
  }
  try {
    if (document.fullscreenElement === root) await document.exitFullscreen();
    else await root.requestFullscreen();
  } catch {
    controlMessage.value = t('tools.json.graphFullscreenFailed');
  }
}
function syncFullscreen(): void {
  isFullscreen.value = document.fullscreenElement === rootElement.value;
  controlMessage.value = isFullscreen.value
    ? t('tools.json.graphFullscreenEntered')
    : t('tools.json.graphFullscreenExited');
  void nextTick(fit);
}

onMounted(() => {
  updateGraph(props.source);
  if (stageElement.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => fit());
    resizeObserver.observe(stageElement.value);
  }
  document.addEventListener('fullscreenchange', syncFullscreen);
});

onBeforeUnmount(() => {
  clearTimeout(updateTimer);
  clearTimeout(fitTimer);
  resizeObserver?.disconnect();
  resizeObserver = null;
  document.removeEventListener('fullscreenchange', syncFullscreen);
  if (document.fullscreenElement === rootElement.value) {
    void document.exitFullscreen().catch(() => undefined);
  }
});

defineExpose({ fit });
</script>

<template>
  <div ref="rootElement" class="json-visualization" :aria-label="t('tools.json.graphAria')">
    <div
      ref="stageElement"
      class="json-visualization__stage"
      :class="{ 'is-ready': state === 'ready' }"
      @wheel="onWheel"
    >
      <svg
        v-if="state === 'ready'"
        class="graph-svg"
        :class="{ 'is-dragging': dragging }"
        role="img"
        :aria-label="t('tools.json.graphSvgAria')"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
      >
        <defs>
          <pattern
            :id="patternId"
            width="22"
            height="22"
            patternUnits="userSpaceOnUse"
            :patternTransform="`translate(${tx} ${ty}) scale(${scale})`"
          >
            <circle cx="1.5" cy="1.5" r="1" class="grid-dot" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" :fill="`url(#${patternId})`" />
        <g :transform="stageTransform">
          <path v-for="edge in edges" :key="edge.key" :d="edge.d" class="graph-edge" fill="none" />
          <g v-for="node in nodes" :key="node.id" :transform="`translate(${node.x} ${node.y})`">
            <rect class="node-card" :width="node.width" :height="node.height" rx="10" />
            <path
              class="node-header-bg"
              :d="`M 10 0 H ${node.width - 10} Q ${node.width} 0 ${node.width} 10 V ${HEADER_H} H 0 V 10 Q 0 0 10 0 Z`"
            />
            <line class="node-divider" x1="0" :x2="node.width" :y1="HEADER_H" :y2="HEADER_H" />
            <text class="node-title" x="12" y="21">{{ node.title }}</text>
            <g
              v-for="(row, i) in node.rows"
              :key="i"
              :transform="`translate(0 ${HEADER_H + i * ROW_H})`"
            >
              <text v-if="row.key" class="row-key" x="12" :y="17">{{ row.key }}</text>
              <text
                class="row-value"
                :class="`is-${row.kind}`"
                :x="row.key ? node.width - 12 : node.width / 2"
                :y="17"
                :text-anchor="row.key ? 'end' : 'middle'"
              >
                {{ row.display }}
              </text>
            </g>
          </g>
        </g>
      </svg>
    </div>

    <div v-if="state === 'empty'" class="json-visualization__state" role="status">
      <strong>{{ t('tools.json.graphEmptyTitle') }}</strong>
      <span>{{ t('tools.json.graphEmptyHint') }}</span>
    </div>

    <div v-else-if="state === 'invalid'" class="json-visualization__state" role="alert">
      <strong>{{ t('tools.json.graphInvalidTitle') }}</strong>
      <span>{{ t('tools.json.graphInvalidHint') }}</span>
      <code v-if="errorMessage">{{ errorMessage }}</code>
    </div>

    <div v-else-if="state === 'limit'" class="json-visualization__state" role="status">
      <strong>{{ t('tools.json.graphLimitTitle') }}</strong>
      <span>{{ errorMessage }}</span>
    </div>

    <div
      v-if="state === 'ready'"
      class="json-visualization__toolbar"
      role="toolbar"
      :aria-label="t('tools.json.graphToolbarAria')"
    >
      <button
        type="button"
        :aria-label="t('tools.json.graphFit')"
        :title="t('tools.json.graphFit')"
        @click="centerView"
      >
        <IconFocusCentered :size="20" aria-hidden="true" />
      </button>
      <button
        type="button"
        :aria-label="
          isFullscreen ? t('tools.json.graphExitFullscreen') : t('tools.json.graphEnterFullscreen')
        "
        :title="
          isFullscreen ? t('tools.json.graphExitFullscreen') : t('tools.json.graphEnterFullscreen')
        "
        @click="toggleFullscreen"
      >
        <IconArrowsMinimize v-if="isFullscreen" :size="20" aria-hidden="true" />
        <IconArrowsMaximize v-else :size="20" aria-hidden="true" />
      </button>
      <button
        type="button"
        :aria-label="t('tools.json.graphZoomOut')"
        :title="t('tools.json.graphZoomOut')"
        @click="zoomOut"
      >
        <IconMinus :size="20" aria-hidden="true" />
      </button>
      <button
        type="button"
        :aria-label="t('tools.json.graphZoomIn')"
        :title="t('tools.json.graphZoomIn')"
        @click="zoomIn"
      >
        <IconPlus :size="20" aria-hidden="true" />
      </button>
    </div>

    <p class="visually-hidden" aria-live="polite">{{ controlMessage }}</p>
  </div>
</template>

<style scoped>
.json-visualization {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--field);
}
.json-visualization__stage {
  width: 100%;
  height: 100%;
  min-height: 0;
}
.graph-svg {
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.graph-svg.is-dragging {
  cursor: grabbing;
}
.grid-dot {
  fill: var(--text-muted);
  opacity: 0.28;
}
.graph-edge {
  stroke: color-mix(in srgb, var(--accent) 62%, var(--text-muted));
  stroke-width: 1.6;
}
.node-card {
  fill: var(--surface);
  stroke: var(--meowv-os-divider);
  stroke-width: 1;
  filter: drop-shadow(0 3px 8px rgb(0 0 0 / 6%));
}
.node-header-bg {
  fill: color-mix(in srgb, var(--meowv-os-accent) 13%, var(--surface));
}
.node-divider {
  stroke: var(--meowv-os-divider);
  stroke-width: 1;
}
.node-title {
  fill: var(--text);
  font-size: 12px;
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.row-key {
  fill: var(--json-token-key, var(--meowv-os-info));
  font-size: 11px;
  font-weight: 500;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.row-value {
  font-size: 11px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.row-value.is-string {
  fill: var(--json-token-string, var(--meowv-os-success));
}
.row-value.is-number {
  fill: var(--json-token-number, var(--meowv-os-warning));
}
.row-value.is-literal {
  fill: var(--json-token-literal, light-dark(#8f3089, #e5a8fa));
}
.row-value.is-ref {
  fill: var(--meowv-os-accent);
  font-weight: 600;
}
.row-value.is-muted {
  fill: var(--text-muted);
}

.json-visualization__toolbar {
  position: absolute;
  z-index: 5;
  bottom: 16px;
  left: 16px;
  display: flex;
  gap: 2px;
  padding: 5px;
  border: 1px solid color-mix(in srgb, var(--meowv-os-divider) 86%, transparent);
  border-radius: 14px;
  align-items: center;
  background: color-mix(in srgb, var(--surface) 95%, transparent);
  box-shadow: 0 8px 24px rgb(15 23 42 / 12%);
  backdrop-filter: blur(10px);
}
.json-visualization__toolbar button {
  display: inline-grid;
  width: 32px;
  height: 32px;
  min-height: 32px !important;
  padding: 0 !important;
  border: 0;
  border-radius: 9px;
  place-items: center;
  background: transparent !important;
  color: var(--text) !important;
  cursor: pointer;
}
.json-visualization__toolbar button:hover,
.json-visualization__toolbar button:focus-visible {
  background: var(--meowv-os-hover) !important;
  color: var(--accent) !important;
}

.json-visualization__state {
  position: absolute;
  inset: 0;
  display: flex;
  padding: 24px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 7px;
  color: var(--text-muted);
  text-align: center;
  background:
    radial-gradient(
        circle,
        color-mix(in srgb, var(--text-muted) 24%, transparent) 1px,
        transparent 1.5px
      )
      0 0 / 20px 20px,
    var(--field);
}
.json-visualization__state strong {
  color: var(--text);
  font-size: 13px;
}
.json-visualization__state span {
  font-size: 11px;
}
.json-visualization__state code {
  max-width: min(460px, 100%);
  margin-top: 3px;
  overflow-wrap: anywhere;
  color: var(--meowv-os-danger);
  font-size: 11px;
}
.json-visualization:fullscreen {
  width: 100vw;
  height: 100vh;
}
.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
