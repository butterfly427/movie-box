<template>
  <!-- 迷你柱状图：纯 SVG，值来自真实数据，零依赖 -->
  <div class="mini-bar">
    <svg viewBox="0 0 200 62" preserveAspectRatio="none" role="img" aria-label="迷你柱状图">
      <line v-for="i in 4" :key="'g' + i" :x1="0" :x2="200" :y1="i * 15" :y2="i * 15" stroke="rgba(107,78,46,.13)" stroke-width="0.5" />
      <rect
        v-for="(v, i) in bars"
        :key="i"
        :x="i * step + 3"
        :y="62 - v"
        :width="Math.max(5, step - 6)"
        :height="Math.max(1, v)"
        :fill="color"
        :opacity="0.55 + (v / max) * 0.45"
        rx="1.5"
      />
    </svg>
    <span v-if="!values.length" class="mini-empty">数据加载中…</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({
  values: { type: Array, default: () => [] },
  color: { type: String, default: '#A63030' },
})
const max = computed(() => Math.max(1, ...props.values))
const step = computed(() => 200 / Math.max(1, props.values.length))
const bars = computed(() => props.values.map((v) => (v / max.value) * 54))
</script>

<style scoped>
.mini-bar { position: relative; flex: 1; min-height: 62px; }
.mini-bar svg { display: block; width: 100%; height: 62px; }
.mini-empty {
  position: absolute; inset: 0;
  display: grid; place-items: center;
  font-size: 10px; color: #9A8264;
}
</style>
