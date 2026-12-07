import { onBeforeUnmount, shallowRef } from 'vue'
import { NOTE_LIMITS, type NoteCanvasState } from '@/domain/note'

export function useNotePointer(commit: (state: NoteCanvasState) => void, shake: () => void) {
  const preview = shallowRef<NoteCanvasState>()
  let drag:
    | {
        pointer: number
        target: HTMLElement
        state: NoteCanvasState
        x: number
        y: number
        area: HTMLElement
        scrollX: number
        scrollY: number
        scale: number
        resize: boolean
        shakeX: number
        shakeAt: number
        direction: number
        reversals: number
      }
    | undefined

  function start(event: PointerEvent, state: NoteCanvasState, resize = false) {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      drag ||
      !(event.currentTarget instanceof HTMLElement) ||
      (!resize &&
        event.target instanceof Element &&
        event.target.closest('button, input, textarea, a'))
    )
      return
    const target = event.currentTarget
    const area = target.closest<HTMLElement>('[data-notes-canvas]')
    if (!area) return
    const scale = area.clientWidth > 0 ? area.getBoundingClientRect().width / area.offsetWidth : 1
    drag = {
      pointer: event.pointerId,
      target,
      state: { ...state },
      x: event.clientX,
      y: event.clientY,
      area,
      scrollX: area.scrollLeft,
      scrollY: area.scrollTop,
      scale: scale || 1,
      resize,
      shakeX: event.clientX,
      shakeAt: performance.now(),
      direction: 0,
      reversals: 0,
    }
    target.setPointerCapture(event.pointerId)
  }

  function move(event: PointerEvent) {
    const current = drag
    if (!current || event.pointerId !== current.pointer) return
    const dx =
      (event.clientX - current.x) / current.scale + current.area.scrollLeft - current.scrollX
    const dy =
      (event.clientY - current.y) / current.scale + current.area.scrollTop - current.scrollY
    if (!preview.value && Math.hypot(dx, dy) < 4) return
    const { state } = current
    if (current.resize) {
      preview.value = {
        ...state,
        width: Math.max(220, Math.min(4000, state.width + dx)),
        height: Math.max(140, Math.min(4000, state.height + dy)),
      }
      return
    }
    preview.value = {
      ...state,
      x: Math.max(0, Math.min(NOTE_LIMITS.canvasPosition, state.x + dx)),
      y: Math.max(0, Math.min(NOTE_LIMITS.canvasPosition, state.y + dy)),
    }
    const distance = event.clientX - current.shakeX
    if (Math.abs(distance) < 40) return
    const now = performance.now()
    const direction = Math.sign(distance)
    if (now - current.shakeAt < 210 && current.direction && current.direction !== direction)
      current.reversals++
    else if (now - current.shakeAt >= 210) current.reversals = 0
    current.direction = direction
    current.shakeX = event.clientX
    current.shakeAt = now
    if (current.reversals === 4) {
      finish(event, false)
      shake()
    }
  }

  function finish(event?: PointerEvent, save = true) {
    if (!drag || (event && event.pointerId !== drag.pointer)) return
    const { target, pointer } = drag
    const value = preview.value
    drag = undefined
    preview.value = undefined
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer)
    if (save && value) commit(value)
  }

  onBeforeUnmount(() => finish(undefined, false))
  return { start, move, finish, preview }
}
