<template>
  <!-- 年代流向篇 · 左页：各年代影片数与均分一览 -->
  <div class="dl">
    <p class="dl__head">年代档案 · 产量 × 口碑</p>
    <div class="dl__rows">
      <div
        v-for="b in buckets"
        :key="b.decade"
        class="dl__row"
        :class="{ 'dl__row--peak': b.movies === maxMovies, 'dl__row--thin': b.movies <= 3 }"
      >
        <span class="dl__decade">{{ b.decade }}s</span>
        <span class="dl__track">
          <u class="dl__bar" :style="{ width: `${(b.movies / maxMovies) * 100}%` }" />
          <em v-if="b.movies === 0" class="dl__thin">—</em>
        </span>
        <span class="dl__meta">
          <b>{{ b.movies }}</b> 部 · {{ share(b.movies) }}%
          <i v-if="b.avg_rating != null"> / {{ b.avg_rating.toFixed(1) }} 分</i>
        </span>
      </div>
    </div>
    <p class="dl__note">{{ conclusion }}</p>
  </div>
</template>

<script setup>
import { computed, inject } from 'vue'

const data = inject('mag-data')

const buckets = computed(() => (data.trends?.buckets || []).slice().sort((a, b) => a.decade - b.decade))
const maxMovies = computed(() => Math.max(1, ...buckets.value.map((b) => b.movies)))
const total = computed(() => buckets.value.reduce((s, b) => s + b.movies, 0))

const share = (n) => (total.value ? ((n / total.value) * 100).toFixed(1) : '0.0')

const conclusion = computed(() => {
  const rows = buckets.value.filter((b) => b.movies > 0)
  if (!rows.length) return '暂无年代数据。'
  const top = rows.reduce((a, b) => (b.movies > a.movies ? b : a))
  const recent = rows.filter((b) => b.decade >= 2000).reduce((s, b) => s + b.movies, 0)
  const recentPct = total.value ? Math.round((recent / total.value) * 100) : 0
  const best = rows.filter((b) => b.avg_rating != null).reduce((a, b) => (!a || b.avg_rating > a.avg_rating ? b : a), null)
  const parts = [`${top.decade}s 收录最多（${top.movies} 部，占 ${share(top.movies)}%）`]
  if (recentPct) parts.push(`2000 年后作品占 ${recentPct}%`)
  if (best) parts.push(`${best.decade}s 口碑最高（${best.avg_rating.toFixed(1)} 分）`)
  return parts.join('；') + '。'
})
</script>

<style scoped>
.dl { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.dl__head { margin: 0 0 8px; font-family: 'Orbitron', sans-serif; font-size: 8.5px; letter-spacing: 2px; color: #9A8264; }
.dl__rows { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; flex-direction: column; justify-content: space-around; }
.dl__row { display: flex; align-items: center; gap: 10px; padding: 4px 0; }
.dl__row--peak .dl__decade { color: #A63030; }
.dl__row--thin .dl__decade, .dl__row--thin .dl__meta { color: #A99A82; }
.dl__decade { font-family: Georgia, serif; font-size: 13px; font-weight: 700; color: #2A1F14; width: 52px; text-align: right; }
.dl__track { flex: 1; height: 14px; background: rgba(107, 78, 46, 0.1); border-radius: 3px; overflow: hidden; position: relative; }
.dl__bar {
  display: block;
  height: 100%;
  background: linear-gradient(90deg, #C4A460, #A63030);
  transition: width 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.dl__thin { position: absolute; right: 6px; top: 0; font-style: normal; font-size: 9px; color: #B4A693; line-height: 14px; }
.dl__meta { font-size: 10.5px; color: #6B5A43; width: 168px; }
.dl__meta b { font-family: Georgia, serif; color: #A63030; }
.dl__meta i { font-style: normal; color: #9A8264; }
.dl__note { margin: 10px 0 0; font-size: 9.5px; line-height: 1.7; color: #9A8264; }
</style>
