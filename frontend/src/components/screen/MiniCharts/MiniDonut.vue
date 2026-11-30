<template>
  <!-- 迷你环形图：conic-gradient + 中心数字，零依赖 -->
  <div class="mini-donut">
    <div
      class="mini-donut__ring"
      :style="{ background: `conic-gradient(${color} 0 ${pct}%, rgba(107,78,46,.14) ${pct}% 100%)` }"
    >
      <div class="mini-donut__hole">
        <b>{{ value }}</b>
        <span>最高分</span>
      </div>
    </div>
    <span v-if="!value" class="mini-donut__empty">加载中…</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({
  total: { type: Number, default: null },
  percent: { type: Number, default: 0 },
  color: { type: String, default: '#A63030' },
})
const pct = computed(() => Math.max(0, Math.min(100, props.percent || 0)))
const value = computed(() => (props.total ? Number(props.total).toFixed(1) : '—'))
</script>

<style scoped>
.mini-donut { position: relative; flex: 1; display: grid; place-items: center; min-height: 62px; }
.mini-donut__ring {
  width: 62px; height: 62px; border-radius: 50%;
  display: grid; place-items: center;
  transition: background 0.6s cubic-bezier(.2,.8,.2,1);
}
.mini-donut__hole {
  width: 44px; height: 44px; border-radius: 50%;
  background: #FFFDF6;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
}
.mini-donut__hole b { font-family: Georgia, serif; font-size: 17px; line-height: 1; color: #A63030; }
.mini-donut__hole span { font-size: 8px; color: #9A8264; margin-top: 2px; }
.mini-donut__empty { position: absolute; bottom: -2px; font-size: 9px; color: #9A8264; }
</style>
