<template>
  <!-- 迷你排行横条：纯 CSS -->
  <div class="mini-rank">
    <div v-for="(it, i) in items" :key="it.label + i" class="mini-rank__row">
      <span class="mini-rank__no">{{ i + 1 }}</span>
      <span class="mini-rank__label" :title="it.label">{{ it.label }}</span>
      <span class="mini-rank__track">
        <i :style="{ width: (it.value / max) * 100 + '%', background: color }" />
      </span>
      <b class="mini-rank__value">{{ fmt(it.value) }}</b>
    </div>
    <span v-if="!items.length" class="mini-rank__empty">数据加载中…</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({
  items: { type: Array, default: () => [] },
  color: { type: String, default: '#A63030' },
})
const max = computed(() => Math.max(1, ...props.items.map((i) => i.value)))
const fmt = (v) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10))
</script>

<style scoped>
.mini-rank { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 5px; min-height: 62px; }
.mini-rank__row { display: flex; align-items: center; gap: 5px; font-size: 9px; }
.mini-rank__no {
  flex: 0 0 12px; height: 12px; border-radius: 2px;
  display: grid; place-items: center;
  background: rgba(107,78,46,.12); color: #8A7355; font-weight: 700;
}
.mini-rank__label {
  flex: 0 0 58px; min-width: 0;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  color: #5B4A36;
}
.mini-rank__track { flex: 1; height: 5px; border-radius: 3px; background: rgba(107,78,46,.12); overflow: hidden; }
.mini-rank__track i { display: block; height: 100%; border-radius: 3px; transition: width 0.7s cubic-bezier(.2,.8,.2,1); }
.mini-rank__value { flex: 0 0 26px; text-align: right; color: #A63030; font-family: Georgia, serif; }
.mini-rank__empty { font-size: 10px; color: #9A8264; }
</style>
