<template>
  <!--
    ============================================================
    导演口碑榜展厅 · 上主图 + 下双栏
    ------------------------------------------------------------
    主图 = 导演口碑榜（按导演聚合、均分排序、至少 2 部）；
    副卡 = 高分片单（PosterRail 胶片架）+ 类型口碑参考（GenreRankCard）。
    ============================================================
  -->
  <div ref="root" class="director-room">
    <RoomHero
      icon="🎥"
      kicker="Masters Behind the Camera"
      title="导演口碑"
      en="Directors who deliver"
      lead="把镜头转向幕后：哪些导演部部稳扎稳打、口碑常青，哪些只是昙花一现——按真实评分聚合，至少两部才上榜。"
      :tags="['导演口碑', '高分片单', '类型参考']"
      :stats="heroStats"
    />
    <RoomSection no="01" zh="导演口碑榜" en="Director Ratings"
      lead="至少两部作品的导演，按作品均分排序——口碑是长跑，不是冲刺。" />
    <section class="dirr__top float-card">
      <DirectorBoard :movies="movies" />
    </section>
    <RoomSection no="02" zh="高分片单 · 类型参考" en="Top Films · Genres"
      lead="口碑最稳的一批影片，以及各类型均分参照系。" />
    <div class="dirr__bottom u-reveal">
      <section class="dirr__cell float-card">
        <PosterRail :movies="movies" />
      </section>
      <section class="dirr__cell float-card">
        <GenreRankCard :by-genre="byGenre" />
      </section>
    </div>
  </div>
</template>

<script setup>
// ============================================================
// 导演口碑榜展厅
// ============================================================
import { computed, ref } from 'vue'
import RoomHero from './RoomHero.vue'
import RoomSection from './RoomSection.vue'
import DirectorBoard from './DirectorBoard.vue'
import PosterRail from './PosterRail.vue'
import GenreRankCard from './GenreRankCard.vue'
import { useReveal } from '../../composables/useReveal.js'

const root = ref(null)
useReveal(root)

const props = defineProps({
  movies: { type: Array, default: () => [] },
  sentiment: { type: Object, default: null },
  movieTotal: { type: Number, default: 0 },
  reviewTotal: { type: Number, default: 0 },
})

// 有导演且带评分的影片数（真实数据，现算）
const directed = computed(() =>
  (props.movies || []).filter((m) => (m.director || '').trim() && Number(m.rating) > 0).length,
)

// 类型口碑榜数据：取情感接口 by_genre（真实聚合）
const byGenre = computed(() => (props.sentiment?.by_genre || []).filter((g) => g.avg_rating != null))

const heroStats = computed(() => [
  { value: props.movieTotal || 0, label: '收录影片' },
  { value: directed.value, label: '有导演评分' },
  { value: (props.sentiment?.by_genre || []).length, label: '口碑类型维度' },
])
</script>

<style scoped>
.director-room { display: flex; flex-direction: column; }
.dirr__top { margin-top: 18px; }
.dirr__bottom { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-top: 18px; }
.dirr__cell { min-height: 320px; }
@media (max-width: 900px) { .dirr__bottom { grid-template-columns: 1fr; } }
</style>
