<template>
  <!-- 迷你折线 + 面积：纯 SVG -->
  <div class="mini-line">
    <svg viewBox="0 0 200 62" preserveAspectRatio="none" role="img" aria-label="迷你折线图">
      <defs>
        <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" :stop-color="color" stop-opacity="0.38" />
          <stop offset="100%" :stop-color="color" stop-opacity="0.02" />
        </linearGradient>
      </defs>
      <line v-for="i in 3" :key="'g' + i" :x1="0" :x2="200" :y1="i * 18" :y2="i * 18" stroke="rgba(107,78,46,.12)" stroke-width="0.5" />
      <template v-if="points.length">
        <polygon :points="area" :fill="`url(#${gid})`" />
        <polyline :points="points" fill="none" :stroke="color" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" />
        <circle v-for="(p, i) in dots" :key="i" :cx="p.x" :cy="p.y" r="1.8" :fill="color" />
      </template>
    </svg>
    <span v-if="!values.length" class="mini-empty">数据加载中…</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({
  values: { type: Array, default: () => [] },
  color: { type: String, default: '#8B6914' },
})
const gid = computed(() => `ml-${Math.random().toString(36).slice(2, 8)}`)
const max = computed(() => Math.max(1, ...props.values))
const dots = computed(() => props.values.map((v, i) => ({
  x: props.values.length === 1 ? 100 : (i / (props.values.length - 1)) * 196 + 2,
  y: 58 - (v / max.value) * 50,
})))
const points = computed(() => dots.value.map((p) => `${p.x},${p.y}`).join(' '))
const area = computed(() => `2,60 ${points.value} 198,60`)
</script>

<style scoped>
.mini-line { position: relative; flex: 1; min-height: 62px; }
.mini-line svg { display: block; width: 100%; height: 62px; }
.mini-empty { position: absolute; inset: 0; display: grid; place-items: center; font-size: 10px; color: #9A8264; }
</style>
