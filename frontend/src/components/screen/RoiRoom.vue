<template>
  <!--
    ============================================================
    投资回报展厅 · 上主图 + 下双栏
    ------------------------------------------------------------
    主图 = 相关矩阵 + 散点回归（CorrelationPanel，预算↔票房↔评分）；
    副卡 = 类型 ROI 箱线（RoiBoxPanel）+ 票房趋势参照。
    ============================================================
  -->
  <div ref="root" class="roi-room">
    <RoomHero
      icon="📈"
      kicker="Money In, Money Out"
      title="投资回报"
      en="What pays off"
      lead="花多少钱、赚回多少、口碑几何——把预算、票房、评分放进同一个坐标系，用相关矩阵和散点回归看清电影这门生意的算术。"
      :tags="['相关矩阵', '散点回归', 'ROI 箱线']"
      :stats="heroStats"
    />
    <RoomSection no="01" zh="预算 · 票房 · 评分" en="Budget · Revenue · Rating"
      lead="三个变量两两之间的相关强度，以及预算-票房的散点与回归线。" />
    <section class="roir__top float-card">
      <CorrelationPanel :correlations="correlations" />
    </section>
    <RoomSection no="02" zh="类型 ROI 分位 · 票房参照" en="ROI Quartiles · Trends"
      lead="各类型投资回报的四分位分布，以及年度票房走势。" />
    <div class="roir__bottom u-reveal">
      <section class="roir__cell float-card">
        <RoiBoxPanel :correlations="correlations" />
      </section>
      <section class="roir__cell float-card">
        <BoxOfficeTrend :years="years" />
      </section>
    </div>
  </div>
</template>

<script setup>
// ============================================================
// 投资回报展厅
// ============================================================
import { computed, ref } from 'vue'
import RoomHero from './RoomHero.vue'
import RoomSection from './RoomSection.vue'
import CorrelationPanel from './CorrelationPanel.vue'
import RoiBoxPanel from './RoiBoxPanel.vue'
import BoxOfficeTrend from './BoxOfficeTrend.vue'
import { useReveal } from '../../composables/useReveal.js'

const root = ref(null)
useReveal(root)

const props = defineProps({
  correlations: { type: Object, default: null },
  years: { type: Array, default: () => [] },
  totalRevenue: { type: Number, default: 0 },
})

const sampleSize = computed(() => props.correlations?.sample_size || 0)
const r2 = computed(() => props.correlations?.regression?.r2 ?? null)

const heroStats = computed(() => [
  { value: sampleSize.value, label: '预算票房样本' },
  { value: r2.value == null ? 0 : r2.value, label: '拟合优度 R²', decimals: 3 },
  { value: props.totalRevenue ? props.totalRevenue / 1e8 : 0, label: '总票房（亿美元）', decimals: 0 },
])
</script>

<style scoped>
.roi-room { display: flex; flex-direction: column; }
.roir__top { margin-top: 18px; }
.roir__bottom { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 18px; }
.roir__cell { min-height: 320px; }
@media (max-width: 900px) { .roir__bottom { grid-template-columns: 1fr; } }
</style>
