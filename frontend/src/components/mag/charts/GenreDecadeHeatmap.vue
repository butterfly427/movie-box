<template>
  <!-- 年代流向篇 · 右页主屏：类型 × 年代影片数热力（悬停看均分） -->
  <div class="gdh">
    <div ref="el" class="gdh__chart" />
    <p class="gdh__note">颜色越深 = 该类型在该年代的影片越多；悬停格子查看影片数与年代均分。</p>
  </div>
</template>

<script setup>
import { computed, inject, watch } from 'vue'
import { useChart, U } from '../../screen/useChart'

const data = inject('mag-data')

const model = computed(() => {
  const decades = data.matrix?.decades || []
  const rows = data.matrix?.rows || []
  const genres = rows.map((r) => r.genre)
  const cells = []
  rows.forEach((r, gi) => {
    for (const c of r.cells || []) {
      if (c.movies > 0) cells.push([decades.indexOf(c.decade), gi, c.movies, c.avg_rating])
    }
  })
  return { decades, genres, cells }
})

const option = computed(() => {
  const { decades, genres, cells } = model.value
  const max = Math.max(1, ...cells.map((c) => c[2]))
  return {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: U.cn },
    grid: { left: 70, right: 16, top: 12, bottom: 46 },
    tooltip: {
      backgroundColor: '#FFFDF6',
      borderColor: 'rgba(107,78,46,0.4)',
      textStyle: { color: U.text, fontSize: 11 },
      formatter(p) {
        const [di, gi, movies, avg] = p.value
        return `<b>${genres[gi]} · ${decades[di]}s</b><br/>影片：${movies} 部<br/>均分：${avg != null ? avg.toFixed(2) : '—'}`
      },
    },
    xAxis: {
      type: 'category',
      data: decades.map((d) => `${d}s`),
      axisLabel: { fontSize: 9, color: U.text2 },
      splitArea: { show: false },
    },
    yAxis: {
      type: 'category',
      data: genres,
      axisLabel: { fontSize: 9.5, color: U.text2 },
    },
    visualMap: {
      min: 0,
      max,
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: 12,
      itemHeight: 90,
      textStyle: { fontSize: 9, color: U.text2 },
      inRange: { color: ['#F2E8D5', '#D9B87C', '#C2410C', '#7A1F1F'] },
    },
    series: [{
      type: 'heatmap',
      data: cells,
      label: { show: false },
      itemStyle: { borderColor: '#FBF6E9', borderWidth: 1.5, borderRadius: 2 },
      emphasis: { itemStyle: { shadowBlur: 6, shadowColor: 'rgba(58,42,26,0.4)' } },
    }],
  }
})

const { el, set } = useChart(() => option.value)
watch(option, (o) => set(o))
</script>

<style scoped>
.gdh { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.gdh__chart { flex: 1 1 auto; min-height: 0; }
.gdh__note { margin: 6px 0 0; font-size: 9.5px; color: #9A8264; }
</style>
