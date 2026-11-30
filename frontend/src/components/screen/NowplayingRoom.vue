<template>
  <!--
    ============================================================
    豆瓣热映展厅 · 上主图 + 下双栏
    ------------------------------------------------------------
    主图 = 豆瓣高分影片 + 情感分布（DoubanPanel）；
    副卡 = 预告片覆盖（CoveragePanel）+ 中外评分分歧（DivergenceChart）。
    ============================================================
  -->
  <div ref="root" class="nowplaying-room">
    <RoomHero
      icon="🎬"
      kicker="Now Showing & Douban Voices"
      title="豆瓣热映"
      en="What China is watching"
      lead="院线在映的影片、豆瓣观众给它们的打分，以及中外两套评分体系的温差——从国内观众的视角，看当下这张正在上映的片单。"
      :tags="['豆瓣高分', '情感分布', '预告覆盖']"
      :stats="heroStats"
    />
    <RoomSection no="01" zh="豆瓣高分 · 观众情感" en="Top Rated · Sentiment"
      lead="当前热映里评分最高的一批，以及豆瓣短评的情感分布。" />
    <section class="npr__top float-card">
      <DoubanPanel :douban="douban" />
    </section>
    <RoomSection no="02" zh="预告覆盖 · 中外分歧" en="Trailers · Divergence"
      lead="有预告片的影片覆盖到哪些年代，以及同一部片在豆瓣与海外的评分差。" />
    <div class="npr__bottom u-reveal">
      <section class="npr__cell float-card">
        <CoveragePanel :douban="douban" />
      </section>
      <section class="npr__cell float-card">
        <DivergenceChart :divergence="divergence" />
      </section>
    </div>
  </div>
</template>

<script setup>
// ============================================================
// 豆瓣热映展厅
// ============================================================
import { computed, ref } from 'vue'
import RoomHero from './RoomHero.vue'
import RoomSection from './RoomSection.vue'
import DoubanPanel from './DoubanPanel.vue'
import CoveragePanel from './CoveragePanel.vue'
import DivergenceChart from './DivergenceChart.vue'
import { useReveal } from '../../composables/useReveal.js'

const root = ref(null)
useReveal(root)

const props = defineProps({
  douban: { type: Object, default: null },
  divergence: { type: Array, default: () => [] },
})

const topCount = computed(() => (props.douban?.top_rated || []).length)
const sentimentTotal = computed(() => props.douban?.sentiment_total || 0)
const withTrailers = computed(() => props.douban?.trailer_coverage?.with_trailers || 0)

const heroStats = computed(() => [
  { value: props.douban?.nowplaying_count || topCount.value, label: '在映影片' },
  { value: sentimentTotal.value, label: '豆瓣短评' },
  { value: withTrailers.value, label: '含预告片' },
])
</script>

<style scoped>
.nowplaying-room { display: flex; flex-direction: column; }
.npr__top { margin-top: 18px; }
.npr__bottom { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 18px; }
.npr__cell { min-height: 320px; }
@media (max-width: 900px) { .npr__bottom { grid-template-columns: 1fr; } }
</style>
