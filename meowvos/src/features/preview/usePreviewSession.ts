import { archiveName, isPacked, type ArchiveFormat } from '@/domain/fileFormats';
import { PREVIEW_BATCH_LIMIT } from '@/domain/file';
import { decodeBitmap } from '@/core/files/preview/bitmap';
import { computed, onScopeDispose, shallowRef, watch } from 'vue';
import type { PreviewSource } from '@/contracts/files';
import {
  type PreviewEncoding,
  type PhotoInfo,
  PREVIEW_LIMITS,
  createPreviewTextReader,
  inspectPreview,
} from '@/core/files/preview';

type Decision = Awaited<ReturnType<typeof inspectPreview>>;
type View =
  | { kind: 'loading' }
  | { kind: 'error'; reason: 'read-failed' | 'decode-failed' }
  | Decision
  | {
      kind: 'bitmap';
      width: number;
      height: number;
      animated: boolean;
      gif: boolean;
      photo?: PhotoInfo;
      bitmap: ImageBitmap;
      svg?: undefined;
    }
  | {
      // SVG 以静态图片方式交给 img 元素渲染，不生成位图，也不执行脚本或加载外部资源。
      kind: 'bitmap';
      width: number;
      height: number;
      animated: false;
      gif: false;
      photo?: undefined;
      svg: File;
      bitmap?: undefined;
    }
  | { kind: 'plain-text'; encoding: PreviewEncoding };

export function usePreviewSession() {
  const files = shallowRef<readonly PreviewSource[]>([]);
  const selectedId = shallowRef<string>();
  const selected = computed(() => files.value.find((item) => item.id === selectedId.value));
  const archive = shallowRef<PreviewSource>();
  const archiveFormat = shallowRef<ArchiveFormat>('zip');
  const member = shallowRef<PreviewSource>();
  const source = computed(() => member.value ?? selected.value);
  let serial = 0;
  watch(
    selected,
    () => {
      archive.value = undefined;
      member.value = undefined;
    },
    { flush: 'sync' },
  );
  function openMember(file: File) {
    const parent = archive.value;
    if (!parent || parent.signal.aborted || source.value !== parent || archiveName(file.name))
      return;
    // 子文件只活在当前预览中，不进入文件批次或最近记录。
    member.value = {
      id: parent.id + '-' + ++serial,
      file,
      signal: parent.signal,
      batchKey: parent.batchKey,
      markReady() {},
    };
  }
  function backToArchive() {
    member.value = undefined;
  }
  const currentIndex = computed(() =>
    files.value.findIndex((item) => item.id === selectedId.value),
  );
  const view = shallowRef<View>();
  const textPages = shallowRef<readonly string[]>([]);
  const textIndex = shallowRef(0);
  const textStatus = shallowRef<{ done: boolean; truncated: boolean; bytesRead: number }>();
  const textLoading = shallowRef(false);
  const textError = shallowRef(false);
  const encodingError = shallowRef(false);
  let textSignal: AbortSignal | undefined;
  let textReader: ReturnType<typeof createPreviewTextReader> | undefined;
  const cleanups = new Map<string, () => void>();

  function jump(id: string) {
    if (id === selectedId.value) backToArchive();
    if (files.value.some((item) => item.id === id && !item.signal.aborted)) selectedId.value = id;
  }
  function move(offset: number) {
    const next = files.value[currentIndex.value + offset];
    if (next) jump(next.id);
  }
  function unregister(id: string) {
    cleanups.get(id)?.();
    cleanups.delete(id);
  }
  function closeBatchFiles() {
    for (const id of cleanups.keys()) unregister(id);
    files.value = [];
    selectedId.value = undefined;
  }
  function receive(item: PreviewSource) {
    if (item.signal.aborted || cleanups.has(item.id)) return;
    const current = selected.value;
    if (current?.batchKey && item.batchKey === current.batchKey) {
      if (files.value.length >= PREVIEW_BATCH_LIMIT) return;
      files.value = [...files.value, item];
    } else {
      for (const old of files.value) unregister(old.id);
      files.value = [item];
      selectedId.value = item.id;
    }
    const abort = () => {
      const index = files.value.findIndex((old) => old.id === item.id);
      const next = files.value.filter((old) => old.id !== item.id);
      unregister(item.id);
      files.value = next;
      if (selectedId.value === item.id)
        selectedId.value = next[Math.min(index, next.length - 1)]?.id;
    };
    item.signal.addEventListener('abort', abort, { once: true });
    cleanups.set(item.id, () => item.signal.removeEventListener('abort', abort));
  }

  const currentText = computed(() => textPages.value[textIndex.value] ?? '');
  const canReadNext = computed(
    () =>
      textIndex.value + 1 < textPages.value.length ||
      (!!textReader && !textStatus.value?.done && !textError.value),
  );
  const reusableMarkReady = new WeakSet<PreviewSource>();
  function markReady(item: PreviewSource) {
    if (source.value !== item || item.signal.aborted || reusableMarkReady.has(item)) return;
    reusableMarkReady.add(item);
    item.markReady();
  }

  async function changeEncoding(encoding: PreviewEncoding) {
    const item = source.value;
    if (!item || view.value?.kind !== 'plain-text' || textLoading.value) return;
    const signal = textSignal;
    if (!signal || signal.aborted) return;
    textLoading.value = true;
    encodingError.value = false;
    try {
      const reader = createPreviewTextReader(item.file, encoding, signal);
      const result = await reader.readNext();
      if (signal.aborted) return;
      textReader = reader;
      textPages.value = [result.text];
      textIndex.value = 0;
      textStatus.value = result;
      textError.value = false;
      view.value = { kind: 'plain-text', encoding };
    } catch {
      if (!signal.aborted) encodingError.value = true;
    } finally {
      if (!signal.aborted) textLoading.value = false;
    }
  }
  async function loadSegments(signal: AbortSignal) {
    const reader = textReader;
    if (!reader || textLoading.value || textError.value) return;
    textLoading.value = true;
    const pages = [...textPages.value];
    let status = textStatus.value;
    try {
      while (!status?.done && !signal.aborted) {
        const result = await reader.readNext();
        if (reader !== textReader) return;
        status = result;
        if (result.text) pages.push(result.text);
      }
      if (!signal.aborted) return pages;
    } catch {
      if (reader === textReader) textError.value = true;
    } finally {
      // 一次提交所有成功读取的段，后续段损坏时仍能翻阅前文。
      if (reader === textReader) {
        textStatus.value = status;
        textPages.value = pages;
        textLoading.value = false;
      }
    }
  }
  function selectSegment(index: number) {
    if (index >= 0 && index < textPages.value.length) textIndex.value = index;
  }
  async function nextText() {
    if (textIndex.value + 1 < textPages.value.length) {
      textIndex.value += 1;
      return;
    }
    const reader = textReader;
    if (!reader || textLoading.value || textStatus.value?.done || textError.value) return;
    textLoading.value = true;
    try {
      const result = await reader.readNext();
      if (textReader !== reader) return;
      textStatus.value = result;
      if (result.text || !textPages.value.length) {
        textPages.value = [...textPages.value, result.text];
        textIndex.value = textPages.value.length - 1;
      }
    } catch {
      if (textReader === reader) textError.value = true;
    } finally {
      if (textReader === reader) textLoading.value = false;
    }
  }

  watch(
    source,
    (item, _, onCleanup) => {
      const generation = new AbortController();
      let bitmap: ImageBitmap | undefined;
      onCleanup(() => {
        generation.abort();
        textReader = undefined;
        textSignal = undefined;
        bitmap?.close();
      });
      encodingError.value = false;
      view.value = item ? { kind: 'loading' } : undefined;
      textPages.value = [];
      textIndex.value = 0;
      textStatus.value = undefined;
      textLoading.value = false;
      textError.value = false;
      if (!item) return;
      if (item === archive.value) {
        view.value = { kind: 'archive', formatId: archiveFormat.value };
        return;
      }
      const live = () =>
        !generation.signal.aborted && !item.signal.aborted && source.value === item;
      const file = item.file;
      void (async () => {
        try {
          const decision = await inspectPreview(file, generation.signal);
          if (!live()) return;
          if (
            decision.kind === 'archive' &&
            (decision.formatId === 'zip' || isPacked(decision.formatId)) &&
            item === selected.value
          ) {
            archiveFormat.value = decision.formatId;
            archive.value = item;
          }
          if (decision.kind === 'image') {
            if (decision.mime === 'image/svg+xml') {
              if (live())
                view.value = {
                  kind: 'bitmap',
                  width: decision.width,
                  height: decision.height,
                  animated: false,
                  gif: false,
                  svg: file,
                };
              return;
            }
            try {
              bitmap = await decodeBitmap(file, decision, generation.signal);
              if (!live()) {
                bitmap.close();
                return;
              }
              if (
                !bitmap.width ||
                !bitmap.height ||
                bitmap.width * bitmap.height > PREVIEW_LIMITS.displayMaxPixels ||
                Math.max(bitmap.width, bitmap.height) > PREVIEW_LIMITS.displayMaxSide
              ) {
                bitmap.close();
                bitmap = undefined;
                view.value = { kind: 'info', reason: 'limit' };
                return;
              }
              const rotated = bitmap.width > bitmap.height !== decision.width > decision.height;
              view.value = {
                kind: 'bitmap',
                animated: decision.animated,
                photo: decision.photo,
                gif: decision.mime === 'image/gif',
                width: rotated ? decision.height : decision.width,
                height: rotated ? decision.width : decision.height,
                bitmap,
              };
            } catch {
              if (live()) view.value = { kind: 'error', reason: 'decode-failed' };
            }
          } else if (decision.kind === 'text') {
            textSignal = generation.signal;
            textReader = createPreviewTextReader(file, decision.encoding, generation.signal);
            await nextText();
            if (!live()) return;
            view.value = textError.value
              ? { kind: 'error', reason: 'read-failed' }
              : { kind: 'plain-text', encoding: decision.encoding };
            if (!textError.value) markReady(item);
          } else {
            view.value =
              decision.kind === 'info' && decision.reason === 'read-failed'
                ? { kind: 'error', reason: 'read-failed' }
                : decision;
          }
        } catch {
          if (live()) view.value = { kind: 'error', reason: 'read-failed' };
        }
      })();
    },
    { flush: 'sync' },
  );
  onScopeDispose(() => {
    for (const id of cleanups.keys()) unregister(id);
  });
  return {
    files,
    source,
    selectedId,
    archive,
    archiveFormat,
    member,
    openMember,
    backToArchive,
    currentIndex,
    view,
    receive,
    closeBatchFiles,
    jump,
    move,
    markReady,
    currentText,
    textIndex,
    textStatus,
    textLoading,
    textError,
    encodingError,
    canReadNext,
    nextText,
    loadSegments,
    selectSegment,
    changeEncoding,
    previousText: () => {
      if (textIndex.value > 0) textIndex.value -= 1;
    },
  };
}
