<template>
  <!--
    ============================================================
    地区市场展厅 · 上主图 + 下双栏
    ------------------------------------------------------------
    主图 = 地区画像（主出品国产量与口碑对照，RegionsPanel）；
    副卡 = 平台分歧散点 + 年代流向参照。
    ============================================================
  -->
  <div ref="root" class="regions-room">
    <RoomHero
      icon="🌍"
      kicker="Where Films Come From"
      title="地区市场"
      en="A world of production"
      lead="电影是地方的艺术：哪个主出品国产量最大、哪里的片子口碑最稳——把 492 部影片按产地摊开，看清全球格局。"
      :tags="['地区画像', '产量口碑', '平台分歧']"
      :stats="heroStats"
    />
    <RoomSection no="01" zh="地区画像" en="Regional Portrait"
      lead="主出品国的产量与均分对照：谁是产量王，谁是口碑王。" />
    <section class="rrg__top float-card">
      <RegionsPanel :regions="regions" />
    </section>
    <RoomSection no="02" zh="分歧散点 · 年代参照" en="Divergence · Timeline"
      lead="不同产地的片子，在豆瓣与海外评分之间分歧多大；以及它们集中在哪些年代。" />
    <div class="rrg__bottom u-reveal">
      <section class="rrg__cell float-card">
        <DivergenceChart :divergence="divergence" />
      </section>
      <section class="rrg__cell float-card">
        <StoryTimeline :trends="trends" />
      </section>
    </div>
  </div>
</template>

<script setup>
// ============================================================
// 地区市场展厅
// ============================================================
import { computed, ref } from 'vue'
import RoomHero from './RoomHero.vue'
import RoomSection from './RoomSection.vue'
import RegionsPanel from './RegionsPanel.vue'
import DivergenceChart from './DivergenceChart.vue'
import StoryTimeline from './StoryTimeline.vue'
import { useReveal } from '../../composables/useReveal.js'

const root = ref(null)
useReveal(root)

const props = defineProps({
  regions: { type: Object, default: null },
  divergence: { type: Array, default: () => [] },
  trends: { type: Object, default: null },
  movieTotal: { type: Number, default: 0 },
  reviewTotal: { type: Number, default: 0 },
})

const regionsCount = computed(() => (props.regions?.items || []).length)
const king = computed(() => {
  const items = props.regions?.items || []
  return items.reduce((a, b) => (b.movies > (a?.movies ?? -1) ? b : a), null)
})

const heroStats = computed(() => [
  { value: props.movieTotal || 0, label: '收录影片' },
  { value: regionsCount.value, label: '出品地区' },
  { value: king.value?.movies || 0, label: `${king.value?.country || ''} 产量` },
])
</script>

<style scoped>
.regions-room { display: flex; flex-direction: column; }
.rrg__top { margin-top: 18px; }
.rrg__bottom { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 18px; }
.rrg__cell { min-height: 320px; }
@media (max-width: 900px) { .rrg__bottom { grid-template-columns: 1fr; } }
</style>
