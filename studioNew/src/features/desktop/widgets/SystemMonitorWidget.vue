<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { browserPlatform, type ProcessorTime } from '@/core/platform/browser'
import { cpuPercent, memoryPercent } from './systemMetrics'

defineProps<{
  size: 'small' | 'medium' | 'large' | 'tall' | 'xlarge'
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const platform = browserPlatform()
const state = ref<'web' | 'loading' | 'permission' | 'ready' | 'error'>(
  platform.kind === 'web' ? 'web' : 'loading',
)
const cpu = ref<number | null>(null)
const memory = ref<number | null>(null)
let previous: ProcessorTime[] | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let generation = 0
let disposed = false
let unsubscribe: (() => void) | undefined

async function refresh(): Promise<void> {
  if (disposed || platform.kind === 'web') return
  const request = ++generation
  clearTimeout(timer)
  try {
    const allowed = await platform.has('system')
    if (disposed || request !== generation) return
    if (!allowed) {
      previous = undefined
      cpu.value = memory.value = null
      state.value = 'permission'
      return
    }
    const current = await platform.system()
    if (disposed || request !== generation) return
    cpu.value = cpuPercent(current.processors, previous)
    memory.value = memoryPercent(current)
    previous = current.processors
    state.value = 'ready'
    timer = setTimeout(() => void refresh(), 2_000)
  } catch {
    if (!disposed && request === generation) {
      previous = undefined
      cpu.value = memory.value = null
      state.value = 'error'
    }
  }
}

async function requestPermission(): Promise<void> {
  state.value = 'loading'
  try {
    await platform.request('system')
    await refresh()
  } catch {
    if (!disposed) state.value = 'error'
  }
}

onMounted(() => {
  unsubscribe = platform.onPermissionChange(() => void refresh())
  void refresh()
})
onUnmounted(() => {
  disposed = true
  clearTimeout(timer)
  unsubscribe?.()
})
</script>

<template>
  <div class="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center" data-system-monitor>
    <span class="text-[18px] leading-none opacity-40">🖥️</span>
    <span class="text-[11px] font-medium text-white/55">{{ t('widget.systemMonitor') }}</span>
    <span v-if="state === 'web'" class="text-[9px] leading-snug text-white/45">{{ t('widget.systemMonitor.webUnavailable') }}</span>
    <button v-else-if="state === 'permission'" type="button" class="text-[10px] text-white/70 underline" @pointerdown.stop @click.stop="requestPermission">
      {{ t('widget.systemMonitor.allow') }}
    </button>
    <span v-else-if="state === 'loading'" role="status" class="text-[10px] text-white/55">{{ t('common.loading') }}</span>
    <div v-else-if="state === 'error'" class="text-[10px] text-white/65">
      <p role="status">{{ t('widget.systemMonitor.error') }}</p>
      <button type="button" class="underline" @pointerdown.stop @click.stop="refresh">{{ t('common.retry') }}</button>
    </div>
    <dl v-else class="grid w-full grid-cols-2 gap-2 text-[11px] text-white/65 tabular-nums">
      <div><dt>CPU</dt><dd class="text-white">{{ cpu === null ? '—' : `${cpu}%` }}</dd></div>
      <div><dt>{{ t('widget.systemMonitor.memory') }}</dt><dd class="text-white">{{ memory === null ? '—' : `${memory}%` }}</dd></div>
    </dl>
  </div>
</template>
