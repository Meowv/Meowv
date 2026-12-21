<script lang="ts">
const hourMarks = Array.from({ length: 12 }, (_, index) => {
  const radians = (index * Math.PI) / 6;
  return {
    number: index || 12,
    angle: index * 30,
    x: 100 + Math.sin(radians) * 74,
    y: 100 - Math.cos(radians) * 74,
  };
});
const quarterMarks = hourMarks.filter(({ number }) => number % 3 === 0);
const minuteMarks = Array.from({ length: 60 }, (_, index) => index)
  .filter((index) => index % 5 !== 0)
  .map((index) => index * 6);
</script>

<script setup lang="ts">
import type { WidgetSize } from '@/domain/desktop';

defineProps<{
  size: WidgetSize;
  hour: number;
  minute: number;
  second: number;
  date?: string;
  zoneLabel?: string;
}>();
</script>

<template>
  <svg
    class="clock-face"
    :class="`clock-face--${size}`"
    viewBox="0 0 200 200"
    preserveAspectRatio="xMidYMid meet"
    aria-hidden="true"
  >
    <circle class="clock-dial" cx="100" cy="100" r="98" />
    <g v-if="size === 'medium'" class="clock-minute-ticks">
      <line
        v-for="angle in minuteMarks"
        :key="angle"
        x1="100"
        y1="9"
        x2="100"
        y2="13"
        :transform="`rotate(${angle} 100 100)`"
      />
    </g>
    <g class="clock-hour-ticks">
      <line
        v-for="{ angle } in hourMarks"
        :key="angle"
        x1="100"
        y1="9"
        x2="100"
        y2="18"
        :transform="`rotate(${angle} 100 100)`"
      />
    </g>
    <g v-if="size !== 'small'" class="clock-numbers">
      <text
        v-for="{ number, x, y } in size === 'mini' ? quarterMarks : hourMarks"
        :key="number"
        :x="x"
        :y="y"
        text-anchor="middle"
        dominant-baseline="central"
      >
        {{ number }}
      </text>
    </g>
    <g class="clock-hands">
      <line
        class="clock-hour-hand"
        x1="100"
        y1="100"
        x2="100"
        y2="53"
        :transform="`rotate(${hour} 100 100)`"
      />
      <line
        class="clock-minute-hand"
        x1="100"
        y1="100"
        x2="100"
        y2="32"
        :transform="`rotate(${minute} 100 100)`"
      />
      <line
        class="clock-second-hand"
        x1="100"
        y1="115"
        x2="100"
        y2="19"
        :transform="`rotate(${second} 100 100)`"
      />
    </g>
    <foreignObject v-if="date" x="43" y="130" width="114" height="31">
      <div class="clock-dial-date">{{ date }}</div>
      <div v-if="zoneLabel" class="clock-dial-zone">{{ zoneLabel }}</div>
    </foreignObject>
    <circle class="clock-axle" cx="100" cy="100" r="3.5" />
  </svg>
</template>

<style scoped>
.clock-dial {
  fill: var(--clock-face);
  stroke: var(--clock-border);
}

.clock-minute-ticks {
  stroke: var(--clock-minute-tick);
  stroke-width: 1.2;
}

.clock-hour-ticks {
  stroke: var(--clock-hour-tick);
  stroke-width: 2.4;
  stroke-linecap: round;
}

.clock-numbers {
  font-family: var(--font-system);
  fill: var(--clock-number);
  font-size: 18px;
  font-weight: var(--font-weight-medium);
}

.clock-face--mini .clock-numbers {
  font-size: 21px;
}

.clock-dial-date,
.clock-dial-zone {
  overflow: hidden;
  color: var(--clock-secondary);
  line-height: 1.25;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
  paint-order: stroke fill;
  -webkit-text-stroke: 2px var(--clock-face);
}

.clock-dial-date {
  font-size: 12px;
  font-weight: 500;
}

.clock-dial-zone {
  display: none;
  font-size: 10px;
}

@container clock (min-width: 152px) and (min-height: 152px) {
  .clock-dial-zone {
    display: block;
  }
}

.clock-hands {
  stroke: var(--clock-hand);
  stroke-linecap: round;
}

.clock-hour-hand {
  stroke-width: 5;
}

.clock-minute-hand {
  stroke-width: 3.6;
}

.clock-second-hand {
  stroke: var(--clock-second-hand);
  stroke-width: 1.4;
}

.clock-axle {
  fill: var(--clock-second-hand);
}

.clock-face--mini,
.clock-face--small {
  .clock-hour-hand {
    stroke-width: 6;
  }

  .clock-minute-hand {
    stroke-width: 4.5;
  }

  .clock-second-hand {
    stroke-width: 2.2;
  }
}
</style>
