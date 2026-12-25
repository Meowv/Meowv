<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount } from 'vue';
import { FACES, type Face, type CubeSolution } from './types';
import { DEFAULT_COLOR_SCHEME as colors } from './core/constants';
import { applyMoves, positionToFacelets, solvedFacelets, solvedPosition } from './core/cube';
import { parseAlgorithm } from './core/notation';
import { validateFacelets } from './core/validator';
import { CubingCubeSolver } from './solver/cubing-solver';
defineOptions({ inheritAttrs: false });
const props = defineProps<{ active: boolean }>();
const emit = defineEmits<{ dirty: [boolean] }>();
const state = ref(solvedFacelets()),
  color = ref<Face>('U'),
  step = ref(0),
  playing = ref(false),
  busy = ref(false),
  status = ref(''),
  rotation = ref(-35);
const result = shallowRef<CubeSolution>();
const current = computed(() =>
  result.value
    ? positionToFacelets(applyMoves(result.value.baseline, result.value.moves.slice(0, step.value)))
    : state.value,
);
const solver = new CubingCubeSolver();
function reset(scramble = false) {
  result.value = undefined;
  step.value = 0;
  playing.value = false;
  status.value = '';
  state.value = scramble
    ? positionToFacelets(applyMoves(solvedPosition(), parseAlgorithm("R U F2 L D B' R2 U'")))
    : solvedFacelets();
  emit('dirty', scramble);
}
async function solve() {
  const check = validateFacelets(state.value);
  if (!check.valid) {
    status.value = check.issues[0].message;
    return;
  }
  busy.value = true;
  status.value = '正在求解…';
  try {
    result.value = await solver.solve(check.position, 0);
    status.value = result.value.algorithm || '已经还原';
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
let timer: number | undefined;
watch([playing, () => props.active], () => {
  clearInterval(timer);
  if (props.active && playing.value)
    timer = window.setInterval(() => {
      if (step.value < (result.value?.moveCount ?? 0)) step.value++;
      else playing.value = false;
    }, 800);
});
onBeforeUnmount(() => clearInterval(timer));
</script>
<template>
  <fieldset class="bar" :disabled="busy">
    <button
      v-for="f in FACES"
      :key="f"
      :style="{ borderBottom: '6px solid ' + colors[f] }"
      :aria-pressed="color === f"
      @click="color = f"
    >
      {{ f }}</button><button @click="reset(true)">示例</button
    ><button @click="reset()">重置</button><button class="primary" @click="solve">求解</button>
  </fieldset>
  <div class="scene">
    <div class="cube" :style="{ transform: 'rotateX(-23deg) rotateY(' + rotation + 'deg)' }">
      <div
        v-for="(f, i) in FACES"
        :key="f"
        class="face"
        :style="{
          transform:
            [
              'rotateX(90deg)',
              'rotateY(90deg)',
              'rotateY(0deg)',
              'rotateX(-90deg)',
              'rotateY(-90deg)',
              'rotateY(180deg)',
            ][i] + ' translateZ(50px)',
        }"
      >
        <span v-for="n in 9" :key="n" :style="{ background: colors[current[i * 9 + n - 1]] }" />
      </div>
    </div>
    <div class="net">
      <div
        v-for="(f, i) in FACES"
        :key="f"
        class="face"
        :style="{ gridArea: ['1/2', '2/3', '2/2', '3/2', '2/1', '2/4'][i] }"
      >
        <button
          v-for="n in 9"
          :key="n"
          :aria-label="f + n"
          :disabled="n === 5 || busy || !!result"
          :style="{ background: colors[current[9 * i + n - 1]] }"
          @click="
            state[9 * i + n - 1] = color;
            emit('dirty', true);
          "
        >
          {{ n === 5 ? f : '' }}
        </button>
      </div>
    </div>
  </div>
  <div class="bar">
    <label>视角<input v-model.number="rotation" type="range" min="-180" max="180" /></label
    ><template v-if="result"
      ><button
        :disabled="!step"
        @click="
          playing = false;
          step--;
        "
      >
        上一步</button
      ><button @click="playing = !playing">{{ playing ? '暂停' : '播放' }}</button
      ><button
        :disabled="step >= result.moveCount"
        @click="
          playing = false;
          step++;
        "
      >
        下一步</button
      >{{ step }} / {{ result.moveCount }} {{ result.moves[step]?.notation
      }}<button
        @click="
          result = undefined;
          playing = false;
          step = 0;
        "
      >
        编辑
      </button></template
    >
  </div>
  <p>{{ status || '选择上方颜色，点击展开图填色。中心块固定。' }}</p>
</template>
<style scoped>
.scene {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  gap: 18px;
  flex-wrap: wrap;
}
.cube {
  width: 100px;
  height: 100px;
  transform-style: preserve-3d;
  margin: 38px;
}
.cube .face {
  position: absolute;
  width: 100%;
  height: 100%;
  backface-visibility: hidden;
}
.face {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-template-rows: repeat(3, 1fr);
  background: #23232a;
  gap: 2px;
  padding: 2px;
}
.net {
  width: min(100%, 320px);
  aspect-ratio: 4/3;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-template-rows: repeat(3, 1fr);
  gap: 4px;
}
.face button,
.face span {
  padding: 0;
  border-radius: 3px;
  color: #222;
  opacity: 1;
}
</style>
