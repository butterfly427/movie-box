<template>
  <!--
    ============================================================
    影评洞察 · 一本可以翻的杂志（参考 Cinema Data Review 跨页）
    ------------------------------------------------------------
    用户 2026-11-30 定调：不要走廊/推门/3D 星系，整页做成一本杂志：
      · 左页 = 封面故事 + 8 宫格分析入口（点图卡翻进对应文章）
      · 右页 = KPI 数字条 + 6 张真实小图表卡（View Analysis 直达）
      · 文章页 = 票房 / 口碑排名 / 年代流向 / 口碑分歧 四篇深度分析

    动效纪律（guanmo-ai 瑞士网格 + 克制微动）：
      无 GSAP 错峰 / 无 progressive blur / 无手绘描边 / 无 WebGL。
      只留 Odometer 数字滚动 + 8px 淡入 + 弹性 hover + 300ms 翻页。
    所有数字来自后端现算，封面上的小图表直接复用同源数据，不硬编码。
    ============================================================
  -->
  <div ref="root" class="mag">
    <!-- ============ 书封面（合上状态）：点击翻开 ============ -->
    <Transition name="book-cover">
      <section v-if="!bookOpened" key="cover" class="book-cover" aria-label="打开影评洞察">
        <div class="book-cover__scene" @click="openBook">
          <div class="book-cover__object" :class="{ 'is-opening': bookOpening }">
            <div class="book-cover__face book-cover__face--front">
              <span class="book-cover__kicker">MOVIE BOX · DATA REVIEW</span>
              <h1 class="book-cover__title">电影盒子<br /><em>数据年鉴</em></h1>
              <p class="book-cover__sub">影评 · 票房 · 口碑 · 流向</p>
              <span class="book-cover__hint">点击翻开</span>
            </div>
            <div class="book-cover__face book-cover__face--spine" />
            <div class="book-cover__face book-cover__face--back" />
          </div>
        </div>
      </section>
    </Transition>

    <!-- ============ 报头：常驻 ============ -->
    <header class="mag__masthead">
      <div class="mag__brand">
        <span class="mag__brand-cn">影评洞察</span>
        <span class="mag__brand-rule" aria-hidden="true" />
        <span class="mag__brand-en">MOVIE BOX · DATA REVIEW</span>
      </div>
      <div class="mag__masthead-right">
        <span class="mag__issue">VOL. 07 · NO. 02 / FEB 2026</span>
        <span class="mag__totals">
          影评 <b><RollingNumber :value="reviewTotal" :duration="1400" /></b> 条
          <i aria-hidden="true">·</i>
          影片 <b><RollingNumber :value="movieTotal" :duration="1200" /></b> 部
        </span>
      </div>
    </header>

    <!-- ============ 主体：封面 ⇄ 文章 ============ -->
    <main ref="scrollBox" class="mag__body">
      <Transition name="mag-page" mode="out-in" @after-enter="onPageSettled">
        <!-- ---------- 封面：双页跨页 ---------- -->
        <section v-if="!current" key="cover" class="mag-cover">
          <div class="mag-spread">
            <!-- ========== 左页：封面故事 ========== -->
            <div class="mag-page-left">
              <div class="mag-page-left__masthead">
                <span>THE CINEMA DATA MAGAZINE</span>
                <span>VOL. 07 · NO. 02</span>
              </div>

              <h1 class="cover-title">Cinema<br />Data <em>Review</em></h1>
              <p class="cover-subtitle">MOVIE ANALYTICS</p>

              <div class="cover-story">
                <div class="cover-story__text">
                  <p class="cover-story__kicker">COVER STORY · 封面故事</p>
                  <h2>全球电影市场<br />的数字版图</h2>
                  <p class="cover-story__lede">
                    从票房到口碑，从年代到地区——<b>{{ reviewTotal.toLocaleString() }}</b> 条真实影评与
                    <b>{{ movieTotal.toLocaleString() }}</b> 部影片，被摊开成一张可以点开的地图。
                  </p>
                  <button type="button" class="cover-cta" @click="open('box')">
                    Read Full Analysis <span aria-hidden="true">→</span>
                  </button>
                </div>
                <!-- 主视觉：真实高票房影片海报拼贴（非装饰图，点开进票房文章） -->
                <button type="button" class="cover-visual" aria-label="打开票房分析" @click="open('box')">
                  <span
                    v-for="(m, i) in coverPosters"
                    :key="m.movie_id + i"
                    class="cover-visual__poster"
                    :style="{
                      backgroundImage: `url(/api/v1/img?url=${encodeURIComponent(m.poster_url || '')})`,
                      zIndex: coverPosters.length - i,
                    }"
                  />
                  <span class="cover-visual__scrim" />
                  <span class="cover-visual__caption">THE GLOBAL BOX OFFICE · {{ boxTop?.title || 'DATA' }}</span>
                </button>
              </div>

              <!-- 8 宫格分析入口（参考图的 EXPLORE THE ANALYSIS） -->
              <div class="cover-explore">
                <p class="cover-explore__head">EXPLORE THE ANALYSIS <i aria-hidden="true" /></p>
                <div class="cover-explore__grid">
                  <button
                    v-for="entry in explore"
                    :key="entry.label"
                    type="button"
                    class="explore-cell"
                    @click="open(entry.key)"
                  >
                    <span class="explore-cell__icon" aria-hidden="true">{{ entry.icon }}</span>
                    <span class="explore-cell__label">{{ entry.label }}</span>
                    <span class="explore-cell__sub">{{ entry.sub }}</span>
                    <span class="explore-cell__go" aria-hidden="true">↗</span>
                  </button>
                </div>
              </div>

              <!-- 左页页脚页码（书的左页 = 偶数页） -->
              <footer class="mag-page-footer mag-page-footer--left">
                <span>电影盒子 · 数据年鉴</span>
                <b>02</b>
              </footer>
            </div>

            <!-- ========== 右页：数据一览 ========== -->
            <div class="mag-page-right">
              <div class="mag-page-right__masthead">
                <span>MOVIE ANALYTICS</span>
                <span>INDUSTRY DATA AT A GLANCE</span>
                <span>CINEMA DATA REVIEW</span>
              </div>

              <!-- KPI 数字条：全部真实现算，同比由年度桶计算 -->
              <div class="kpi-strip">
                <div v-for="k in kpis" :key="k.label" class="kpi">
                  <span class="kpi__icon" aria-hidden="true">{{ k.icon }}</span>
                  <div class="kpi__body">
                    <b class="kpi__value">{{ k.display }}</b>
                    <span class="kpi__label">{{ k.label }}</span>
                    <span v-if="k.delta" class="kpi__delta" :class="k.deltaUp ? 'is-up' : 'is-down'">
                      {{ k.delta }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- 6 张真实小图表卡 -->
              <div class="glance-grid">
                <!-- 票房趋势：年度票房柱状 -->
                <button type="button" class="glance-card" @click="open('box')">
                  <span class="glance-card__head">
                    <b>Box Office Trends</b>
                    <i>年度票房（亿美元）</i>
                  </span>
                  <MiniBar :values="boxYearValues" color="#A63030" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>

                <!-- 上映年代：各年代影片数折线 -->
                <button type="button" class="glance-card" @click="open('flow')">
                  <span class="glance-card__head">
                    <b>Release Timeline</b>
                    <i>各年代影片数</i>
                  </span>
                  <MiniLine :values="decadeValues" color="#8B6914" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>

                <!-- 类型分布：各类型均分环形 -->
                <button type="button" class="glance-card" @click="open('rank')">
                  <span class="glance-card__head">
                    <b>Genre Distribution</b>
                    <i>类型口碑 TOP</i>
                  </span>
                  <MiniDonut :total="genreTop?.avg_rating" :percent="genrePercent" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>

                <!-- 地区画像：主出品国影片数横条 -->
                <button type="button" class="glance-card" @click="open('flow')">
                  <span class="glance-card__head">
                    <b>Regional Markets</b>
                    <i>主出品国 TOP 5</i>
                  </span>
                  <MiniRank :items="regionTop" color="#A63030" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>

                <!-- 评分分布：影评情感桶 -->
                <button type="button" class="glance-card" @click="open('rank')">
                  <span class="glance-card__head">
                    <b>Rating Analysis</b>
                    <i>影评情感分布</i>
                  </span>
                  <MiniBar :values="sentimentValues" color="#B0892C" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>

                <!-- TOP 影片：全球票房榜 -->
                <button type="button" class="glance-card" @click="open('box')">
                  <span class="glance-card__head">
                    <b>Top Performers</b>
                    <i>全球票房 TOP 5</i>
                  </span>
                  <MiniRank :items="boxTop5" color="#8B6914" />
                  <span class="glance-card__cta">View Analysis →</span>
                </button>
              </div>

              <!-- 底部胶片条：真实海报（海报未到位时留 5 格齿孔占位，保持杂志质感） -->
              <div class="filmstrip" aria-hidden="true">
                <span
                  v-for="(m, i) in filmstripFrames"
                  :key="'fs' + i"
                  class="filmstrip__frame"
                  :class="{ 'filmstrip__frame--empty': !m.poster_url }"
                  :style="m.poster_url ? { backgroundImage: `url(/api/v1/img?url=${encodeURIComponent(m.poster_url)})` } : {}"
                />
              </div>

              <!-- 右页页脚页码（书的右页 = 奇数页） -->
              <footer class="mag-page-footer mag-page-footer--right">
                <span>{{ movieTotal.toLocaleString() }} 部影片 · {{ reviewTotal.toLocaleString() }} 条影评</span>
                <b>03</b>
              </footer>
            </div>
          </div>
        </section>

        <!-- ---------- 文章页 ----------
             外层套 .dashboard-container.is-scroll：四篇分析文章的纸卡/章节/滚动揭示
             样式全部挂在这个前缀下（universe.css 8~11 节），套上即原样复用，
             不需要改 universe.css 的 55 处选择器。 -->
        <article v-else :key="current" class="dashboard-container is-scroll mag-article">
          <nav class="mag-article__nav">
            <button type="button" class="mag-navlink" @click="goCover">← 返回目录</button>
            <span class="mag-article__crumb"><i>影评洞察</i> / {{ currentArticle?.zh }}</span>
            <button type="button" class="mag-navlink" @click="nextArticle">{{ nextArticleName }} →</button>
          </nav>

          <BoxOfficeStage
            v-if="current === 'box'"
            :gallery="boxOffice?.gallery || []"
            :total-movies="boxOffice?.total_movies || 0"
            :total-revenue="boxOffice?.total_revenue || 0"
            :top-year="boxOffice?.top_year"
            :years="boxOffice?.years || []"
            :pick="boxPick"
            :correlations="correlations"
            @pick="boxPick = $event"
          />
          <RankRoom
            v-else-if="current === 'rank'"
            :matrix="matrix" :douban="douban" :sentiment="sentiment" :movies="movies"
            :correlations="correlations" :movie-total="movieTotal" :review-total="reviewTotal"
          />
          <FlowRoom
            v-else-if="current === 'flow'"
            :matrix="matrix" :trends="trends" :regions="regions" :douban="douban"
            :movies="movies" :flows="flows" :movie-total="movieTotal" :review-total="reviewTotal"
          />
          <DivergeRoom
            v-else-if="current === 'diverge'"
            :divergence="douban?.rating_divergence || []" :polarizing="polarizing"
            :douban="douban" :correlations="correlations"
            :movie-total="movieTotal" :review-total="reviewTotal"
          />
          <DirectorRoom
            v-else-if="current === 'director'"
            :movies="movies" :sentiment="sentiment"
            :movie-total="movieTotal" :review-total="reviewTotal"
          />
          <RegionsRoom
            v-else-if="current === 'regions'"
            :regions="regions" :divergence="douban?.rating_divergence || []" :trends="trends"
            :movie-total="movieTotal" :review-total="reviewTotal"
          />
          <RoiRoom
            v-else-if="current === 'roi'"
            :correlations="correlations" :years="boxOffice?.years || []" :total-revenue="totalRevenue"
          />
          <NowplayingRoom
            v-else-if="current === 'nowplaying'"
            :douban="douban" :divergence="douban?.rating_divergence || []"
          />
        </article>
      </Transition>
    </main>

    <!-- ============ 页脚：真实影评流 ============ -->
    <footer class="mag__stream">
      <div class="mag__stream-label">读者来信 · 真实影评</div>
      <div class="mag__stream-track">
        <div class="mag__stream-inner" :style="{ animationDuration: streamDur }">
          <span v-for="(c, i) in loopChips" :key="'s' + i" class="mag__chip">
            <i :class="c.tone === 'neg' ? 'is-neg' : 'is-pos'">{{ c.tone === 'neg' ? '差评' : '好评' }}</i>
            <b v-if="c.title">《{{ c.title }}》</b>{{ c.text }}
          </span>
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { api } from '../api'
import RollingNumber from '../components/screen/RollingNumber.vue'
import BoxOfficeStage from '../components/screen/BoxOfficeStage.vue'
import RankRoom from '../components/screen/RankRoom.vue'
import FlowRoom from '../components/screen/FlowRoom.vue'
import DivergeRoom from '../components/screen/DivergeRoom.vue'
import DirectorRoom from '../components/screen/DirectorRoom.vue'
import RegionsRoom from '../components/screen/RegionsRoom.vue'
import RoiRoom from '../components/screen/RoiRoom.vue'
import NowplayingRoom from '../components/screen/NowplayingRoom.vue'
import MiniBar from '../components/screen/MiniCharts/MiniBar.vue'
import MiniLine from '../components/screen/MiniCharts/MiniLine.vue'
import MiniDonut from '../components/screen/MiniCharts/MiniDonut.vue'
import MiniRank from '../components/screen/MiniCharts/MiniRank.vue'

const root = ref(null)
const scrollBox = ref(null)

/* ---------- 书封面状态：合上 → 翻开（一次性动画） ---------- */
const bookOpened = ref(false)
const bookOpening = ref(false)
function openBook() {
  if (bookOpening.value) return
  bookOpening.value = true
  setTimeout(() => {
    bookOpened.value = true
    bookOpening.value = false
  }, 850)
}

/* ---------- 真实数据 ---------- */
const movies = ref([])
const sentiment = ref(null)
const trends = ref(null)
const matrix = ref(null)
const boxOffice = ref(null)
const boxPick = ref(null)
const douban = ref(null)
const polarizing = ref(null)
const regions = ref(null)
const correlations = ref(null)
const flows = ref(null)
const reviews = ref([])

const reviewTotal = computed(() => sentiment.value?.total || 0)
const movieTotal = computed(() => trends.value?.total_movies || 0)
const totalRevenue = computed(() => boxOffice.value?.total_revenue || 0)

/* ---------- 封面 KPI：全部现算 ---------- */
const kpis = computed(() => {
  const years = boxOffice.value?.years || []
  let delta = ''
  let up = true
  if (years.length >= 2) {
    const a = years[years.length - 2]?.revenue || 0
    const b = years[years.length - 1]?.revenue || 0
    if (a > 0) {
      const d = Math.round(((b - a) / a) * 1000) / 10
      delta = `${d >= 0 ? '+' : ''}${d}% YoY`
      up = d >= 0
    }
  }
  return [
    {
      icon: '🏷', label: '全球总票房',
      display: totalRevenue.value ? `$${(totalRevenue.value / 1e9).toFixed(2)}B` : '—',
      delta, deltaUp: up,
    },
    {
      icon: '🎞', label: '收录影片',
      display: movieTotal.value ? movieTotal.value.toLocaleString() : '—',
      delta: trends.value?.with_year
        ? `${Math.round((trends.value.with_year / movieTotal.value) * 100)}% 有年份`
        : '', deltaUp: true,
    },
    {
      icon: '✍', label: '真实影评',
      display: reviewTotal.value ? reviewTotal.value.toLocaleString() : '—',
      delta: sentiment.value?.positive_ratio
        ? `${Math.round(sentiment.value.positive_ratio * 100)}% 好评`
        : '', deltaUp: true,
    },
    {
      icon: '★', label: '平均评分',
      display: avgRating.value ? avgRating.value.toFixed(1) : '—',
      delta: genreTop.value ? `最高：${genreTop.value.genre}` : '', deltaUp: true,
    },
  ]
})
const avgRating = computed(() => {
  const ms = movies.value
  const rated = ms.filter((m) => Number(m.rating) > 0)
  return rated.length ? rated.reduce((s, m) => s + Number(m.rating), 0) / rated.length : 0
})

/* ---------- 六张小图的数据 ---------- */
const boxYearValues = computed(() => (boxOffice.value?.years || []).slice(-8).map((y) => y.revenue / 1e8))
const decadeValues = computed(() => (trends.value?.buckets || []).map((b) => b.movies))
const sentimentValues = computed(() => (sentiment.value?.buckets || []).map((b) => b.count))
const genreTop = computed(() => {
  const list = (sentiment.value?.by_genre || []).filter((g) => g.avg_rating != null)
  return list.length ? list[0] : null
})
const genrePercent = computed(() => Math.min(100, Math.round((genreTop.value?.avg_rating || 0) * 10)))
const regionTop = computed(() =>
  (regions.value?.items || []).slice(0, 5).map((r) => ({ label: r.country, value: r.movies })),
)
const boxTop = computed(() => (boxOffice.value?.gallery || [])[0] || null)
const boxTop5 = computed(() =>
  (boxOffice.value?.gallery || []).slice(0, 5).map((g) => ({
    label: g.title || g.title_en || '未命名', value: g.revenue / 1e8,
  })),
)
const coverPosters = computed(() => {
  const withPoster = (boxOffice.value?.gallery || []).filter((g) => g.poster_url)
  if (withPoster.length >= 4) return withPoster.slice(0, 4)
  return (movies.value || []).filter((m) => m.poster_url).slice(0, 4)
})
// 胶片条固定 5 格：海报未到位时用空齿孔占位，避免整条消失
const filmstripFrames = computed(() => {
  const frames = coverPosters.value.slice(0, 5)
  return frames.length ? frames : Array.from({ length: 5 }, () => ({ poster_url: '' }))
})

/* ---------- 封面入口 & 文章导航 ---------- */
const explore = [
  { key: 'box', label: '票房趋势', sub: 'Box Office', icon: '🎬' },
  { key: 'rank', label: '类型口碑', sub: 'Genre Rating', icon: '★' },
  { key: 'flow', label: '年代流向', sub: 'Era Flow', icon: '🌊' },
  { key: 'diverge', label: '平台分歧', sub: 'Score Gap', icon: '⚖' },
  { key: 'director', label: '导演榜', sub: 'Directors', icon: '🎥' },
  { key: 'regions', label: '地区市场', sub: 'Regions', icon: '🌍' },
  { key: 'roi', label: '投资回报', sub: 'ROI', icon: '📈' },
  { key: 'nowplaying', label: '豆瓣热映', sub: 'Now Showing', icon: '🍿' },
]
const articles = computed(() => [
  { key: 'box', zh: '票房分析' },
  { key: 'rank', zh: '口碑排名' },
  { key: 'flow', zh: '年代流向' },
  { key: 'diverge', zh: '口碑分歧' },
  { key: 'director', zh: '导演口碑' },
  { key: 'regions', zh: '地区市场' },
  { key: 'roi', zh: '投资回报' },
  { key: 'nowplaying', zh: '豆瓣热映' },
])
const current = ref(null)
const currentArticle = computed(() => articles.value.find((a) => a.key === current.value))
const currentIndex = computed(() => articles.value.findIndex((a) => a.key === current.value))
const nextArticleName = computed(() => {
  const next = articles.value[(currentIndex.value + 1) % articles.value.length]
  return next ? next.zh : '下一篇'
})
function scrollTop() {
  nextTick(() => { if (scrollBox.value) scrollBox.value.scrollTop = 0 })
}
function open(key) { current.value = key; scrollTop() }
function goCover() { current.value = null; scrollTop() }
function nextArticle() {
  const next = articles.value[(currentIndex.value + 1) % articles.value.length]
  if (next) open(next.key)
}
function onPageSettled() { scrollTop() }

/* ---------- 影评流：两遍拼接 + 45px/s 恒速 ---------- */
const ZH_NEG = ['烂', '差劲', '难看', '无聊', '失望', '尴尬', '睡着', '催眠', '糟蹋', '狗血', '退票', '翻车', '吐槽', '莫名其妙', '看不下去', '浪费']
const ZH_POS = ['好看', '精彩', '震撼', '经典', '推荐', '喜欢', '感动', '完美', '神作', '惊喜', '优秀', '封神', '治愈', '牛', '杰作', '不错']
function guessTone(text) {
  const t = text || ''
  if (ZH_NEG.some((w) => t.includes(w))) return 'negative'
  if (ZH_POS.some((w) => t.includes(w))) return 'positive'
  return 'positive'
}
function cjkRatio(text) {
  const t = (text || '').replace(/\s/g, '')
  if (!t) return 0
  let n = 0
  for (const ch of t) if (ch >= '\u4e00' && ch <= '\u9fff') n++
  return n / t.length
}
const chips = computed(() => reviews.value.map((r) => ({
  title: r.title, text: r.text,
  tone: r.sentiment === 'negative' ? 'neg' : 'pos',
})))
const loopChips = computed(() => (chips.value.length ? [...chips.value, ...chips.value] : []))
const streamDur = ref('160s')
watch(loopChips, async () => {
  await nextTick()
  const track = root.value?.querySelector('.mag__stream-inner')
  if (!track) return
  const oneLoop = track.scrollWidth / 2
  if (oneLoop > 0) streamDur.value = `${Math.max(60, Math.round(oneLoop / 45))}s`
}, { flush: 'post' })

/* ---------- 数据拉取 ---------- */
onMounted(async () => {
  document.body.classList.add('u-body-lock')
  document.documentElement.classList.add('u-body-lock')

  const q = new URLSearchParams(location.search).get('article')
  if (q && articles.value.some((a) => a.key === q)) {
    current.value = q
    bookOpened.value = true // 深链直达：跳过封面翻开动画
  }

  const pages = await Promise.all(
    [1, 2].map((page) =>
      api.searchMovies({ size: 50, sort: 'popularity', with_facets: false, page }).catch(() => null),
    ),
  )
  const seen = new Set()
  const all = []
  for (const r of pages) for (const m of r?.hits || []) {
    if (seen.has(m.movie_id)) continue
    seen.add(m.movie_id)
    all.push(m)
  }
  movies.value = all

  api.sentimentStats().then((d) => { sentiment.value = d }).catch(() => {})
  api.trends().then((d) => { trends.value = d }).catch(() => {})
  api.matrix().then((d) => { matrix.value = d }).catch(() => {})
  api.boxOffice(24).then((d) => { boxOffice.value = d }).catch(() => {})
  api.doubanInsights().then((d) => { douban.value = d }).catch(() => {})
  api.polarizing().then((d) => { polarizing.value = d }).catch(() => {})
  api.regions().then((d) => { regions.value = d }).catch(() => {})
  api.correlations().then((d) => { correlations.value = d }).catch(() => {})
  api.flows().then((d) => { flows.value = d }).catch(() => {})

  try {
    const revPages = await Promise.all(
      [1, 2].map((page) =>
        api.searchReviews({ q: null, lang: 'zh', size: 50, sort: 'relevance', with_facets: false, page }).catch(() => null),
      ),
    )
    const allRev = []
    for (const r of revPages) for (const h of r?.hits || []) allRev.push(h)
    reviews.value = allRev
      .filter((r) => cjkRatio(r.text) > 0.3)
      .map((r) => ({
        title: (r.movie_title || '').trim(),
        text: (r.text || '').replace(/[*_>#`]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 48) || '（空文本）',
        sentiment: r.sentiment || guessTone(r.text),
      }))
  } catch { /* 影评流降级不影响正文 */ }
})

onBeforeUnmount(() => {
  document.body.classList.remove('u-body-lock')
  document.documentElement.classList.remove('u-body-lock')
})
</script>

<style scoped>
/* ============ 杂志壳 ============ */
.mag {
  position: relative;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: #EFE7D6;
  color: #33291C;
  overflow: hidden;
}
.mag__masthead {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  height: 56px;
  padding: 0 40px;
  background: #2E2419;
  color: #F5EAD4;
  z-index: 6;
}
.mag__brand { display: flex; align-items: center; gap: 14px; }
.mag__brand-cn {
  font-family: Georgia, 'Songti SC', serif;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 3px;
}
.mag__brand-rule { width: 1px; height: 18px; background: rgba(245, 234, 212, 0.35); }
.mag__brand-en {
  font-family: 'Orbitron', sans-serif;
  font-size: 9.5px;
  letter-spacing: 2.4px;
  opacity: 0.75;
}
.mag__masthead-right { display: flex; align-items: center; gap: 26px; }
.mag__issue { font-family: 'Orbitron', sans-serif; font-size: 9.5px; letter-spacing: 2px; opacity: 0.7; }
.mag__totals { font-size: 12px; letter-spacing: 0.5px; }
.mag__totals b { color: #F0B88A; font-family: Georgia, serif; font-size: 16px; margin: 0 2px; }
.mag__totals i { margin: 0 8px; font-style: normal; opacity: 0.4; }

.mag__body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
}
.mag__body::-webkit-scrollbar { width: 8px; }
.mag__body::-webkit-scrollbar-thumb { background: rgba(139, 69, 19, 0.25); border-radius: 8px; }

/* ============ 封面：双页跨页 ============ */
.mag-cover { padding: 18px 24px 24px; }
.mag-spread {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 0;
  max-width: 1600px;
  margin: 0 auto;
  background: #FBF6E9;
  box-shadow: 0 20px 60px rgba(58, 42, 26, 0.28), 0 0 0 1px rgba(107, 78, 46, 0.2);
  /* 中缝阴影：两页装订感 */
  position: relative;
}
.mag-spread::before {
  content: '';
  position: absolute;
  top: 0; bottom: 0; left: 50%;
  width: 28px;
  transform: translateX(-50%);
  background: linear-gradient(90deg, transparent, rgba(60, 40, 22, 0.13) 42%, rgba(60, 40, 22, 0.16) 50%, rgba(60, 40, 22, 0.13) 58%, transparent);
  pointer-events: none;
  z-index: 2;
}
.mag-page-left, .mag-page-right {
  padding: 26px 34px 30px;
  min-width: 0;
}
.mag-page-left {
  background:
    repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 107, 71, 0.03) 31px 32px),
    #FBF6E9;
}
.mag-page-right {
  background:
    repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 107, 71, 0.03) 31px 32px),
    #F7F0E0;
}
.mag-page-left__masthead, .mag-page-right__masthead {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-family: 'Orbitron', sans-serif;
  font-size: 8.5px;
  letter-spacing: 2px;
  color: #8A7355;
  border-bottom: 1px solid rgba(107, 78, 46, 0.35);
  padding-bottom: 9px;
  margin-bottom: 18px;
}

/* ---------- 左页：封面故事 ---------- */
.cover-title {
  margin: 0;
  font-family: Georgia, 'Songti SC', serif;
  font-size: clamp(46px, 5.4vw, 86px);
  font-weight: 700;
  line-height: 0.92;
  letter-spacing: -2px;
  color: #2A1F14;
}
.cover-title em { font-style: italic; color: #A63030; }
.cover-subtitle {
  margin: 12px 0 0;
  font-family: 'Orbitron', sans-serif;
  font-size: 10px;
  letter-spacing: 5px;
  color: #8A7355;
}
.cover-story {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
  gap: 18px;
  margin-top: 22px;
}
.cover-story__kicker {
  margin: 0 0 8px;
  font-family: 'Orbitron', sans-serif;
  font-size: 9px;
  letter-spacing: 2px;
  color: #A63030;
}
.cover-story__text h2 {
  margin: 0 0 10px;
  font-family: Georgia, 'Songti SC', serif;
  font-size: clamp(22px, 2.2vw, 34px);
  line-height: 1.2;
  color: #2A1F14;
}
.cover-story__lede {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.85;
  color: #6B5A43;
}
.cover-story__lede b { color: #A63030; font-family: Georgia, serif; font-size: 14px; }
.cover-cta {
  margin-top: 14px;
  border: none;
  padding: 9px 18px;
  border-radius: 3px;
  background: #A63030;
  color: #FFF6E6;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 1px;
  cursor: pointer;
  transition: background 0.22s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.cover-cta:hover { background: #8B2525; transform: translateY(-2px); }
.cover-cta span { margin-left: 6px; }

/* 主视觉：真实海报斜向叠放 */
.cover-visual {
  position: relative;
  min-height: 230px;
  border: 1px solid rgba(107, 78, 46, 0.35);
  background: #2A1F14;
  overflow: hidden;
  cursor: pointer;
  padding: 0;
}
.cover-visual__poster {
  position: absolute;
  width: 62%;
  height: 118%;
  top: -12%;
  left: 18%;
  background-size: cover;
  background-position: center;
  filter: sepia(0.35) contrast(1.05);
  transform: rotate(-6deg) scale(0.98);
  transform-origin: center;
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1);
  box-shadow: -6px 8px 18px rgba(0, 0, 0, 0.45);
}
.cover-visual__poster:nth-child(2) { left: 4%; transform: rotate(-13deg) scale(0.9); filter: sepia(0.55) brightness(0.7); }
.cover-visual__poster:nth-child(3) { left: 34%; transform: rotate(3deg) scale(0.9); filter: sepia(0.5) brightness(0.65); }
.cover-visual__poster:nth-child(4) { left: 52%; transform: rotate(11deg) scale(0.86); filter: sepia(0.6) brightness(0.55); }
.cover-visual:hover .cover-visual__poster { transform: rotate(-2deg) scale(1.02); }
.cover-visual__scrim {
  position: absolute;
  inset: 0;
  z-index: 9;
  background: linear-gradient(180deg, transparent 40%, rgba(30, 20, 12, 0.88) 100%);
}
.cover-visual__caption {
  position: absolute;
  left: 14px;
  bottom: 12px;
  z-index: 10;
  font-family: 'Orbitron', sans-serif;
  font-size: 9px;
  letter-spacing: 1.8px;
  color: #F5EAD4;
}

/* 8 宫格入口 */
.cover-explore { margin-top: 24px; }
.cover-explore__head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 0 0 10px;
  font-family: 'Orbitron', sans-serif;
  font-size: 9.5px;
  letter-spacing: 3px;
  color: #8A7355;
}
.cover-explore__head i { flex: 1; height: 1px; background: rgba(107, 78, 46, 0.3); }
.cover-explore__grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 7px;
}
.explore-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 78px;
  padding: 12px 11px;
  border: 1px solid rgba(107, 78, 46, 0.3);
  border-radius: 3px;
  background: #FFFDF6;
  text-align: left;
  cursor: pointer;
  color: inherit;
  transition: background 0.22s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.explore-cell:hover { background: #F0E2C9; transform: translateY(-4px); }
.explore-cell__icon { font-size: 16px; line-height: 1; }
.explore-cell__label {
  font-family: Georgia, 'Songti SC', serif;
  font-size: 13px;
  font-weight: 700;
  color: #2A1F14;
}
.explore-cell__sub { font-family: 'Orbitron', sans-serif; font-size: 8px; letter-spacing: 1px; color: #9A8264; }
.explore-cell__go {
  position: absolute;
  right: 9px;
  bottom: 8px;
  font-size: 13px;
  color: #A63030;
  transition: transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.explore-cell:hover .explore-cell__go { transform: translate(2px, -2px); }

/* ---------- 右页：数据一览 ---------- */
.mag-page-right__masthead { letter-spacing: 1.6px; }
.kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 9px;
  margin-bottom: 14px;
}
.kpi {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px 11px;
  background: #FFFDF6;
  border: 1px solid rgba(107, 78, 46, 0.28);
  border-radius: 3px;
}
.kpi__icon { font-size: 17px; line-height: 1.1; }
.kpi__body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.kpi__value {
  font-family: Georgia, serif;
  font-size: clamp(18px, 1.7vw, 26px);
  line-height: 1;
  color: #2A1F14;
  white-space: nowrap;
}
.kpi__label { font-size: 10px; color: #8A7355; letter-spacing: 0.5px; white-space: nowrap; }
.kpi__delta { font-size: 9px; font-weight: 700; }
.kpi__delta.is-up { color: #2E7D5B; }
.kpi__delta.is-down { color: #A63030; }

.glance-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.glance-card {
  display: flex;
  flex-direction: column;
  gap: 9px;
  min-height: 152px;
  padding: 13px 14px;
  border: 1px solid rgba(107, 78, 46, 0.28);
  border-radius: 3px;
  background: #FFFDF6;
  text-align: left;
  cursor: pointer;
  color: inherit;
  transition: background 0.22s ease, transform 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.glance-card:hover { background: #F8F0DE; transform: translateY(-3px); }
.glance-card__head { display: flex; flex-direction: column; gap: 2px; }
.glance-card__head b {
  font-family: Georgia, serif;
  font-size: 13px;
  color: #2A1F14;
}
.glance-card__head i { font-style: normal; font-size: 9.5px; color: #9A8264; }
.glance-card__cta {
  margin-top: auto;
  align-self: flex-end;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.6px;
  color: #A63030;
}

/* 底部胶片条 */
.filmstrip {
  display: flex;
  gap: 5px;
  margin-top: 16px;
  padding: 7px 5px;
  background: #2A1F14;
  border-radius: 2px;
  overflow: hidden;
}
.filmstrip__frame {
  flex: 1;
  height: 48px;
  background-size: cover;
  background-position: center;
  filter: sepia(0.45) brightness(0.8);
  border: 2px dashed rgba(245, 234, 212, 0.35);
}
.filmstrip__frame--empty {
  background:
    linear-gradient(135deg, rgba(245, 234, 212, 0.07) 25%, transparent 25%, transparent 75%, rgba(245, 234, 212, 0.07) 75%),
    #3B2E20;
  background-size: 12px 12px;
}

/* ============ 文章页 ============ */
/* 文章根复用 .dashboard-container.is-scroll 的纸卡样式，但滚动交给外层 .mag__body，
   所以覆盖高度/溢出为 auto，避免双层滚动容器。 */
.mag-article {
  min-height: 100%;
  height: auto;
  overflow: visible;
  padding-bottom: 40px;
}
.mag-article__nav {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 34px;
  background: rgba(251, 246, 233, 0.95);
  border-bottom: 1px solid rgba(107, 78, 46, 0.25);
}
.mag-navlink {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 1px;
  color: #A63030;
  padding: 6px 12px;
  border-radius: 20px;
  transition: background 0.2s ease, color 0.2s ease;
}
.mag-navlink:hover { background: #A63030; color: #FFF6E6; }
.mag-article__crumb { font-size: 11.5px; color: #8A7355; letter-spacing: 1px; }
.mag-article__crumb i { font-style: normal; opacity: 0.65; }
.mag-article :deep(.box-stage),
.mag-article :deep(.rank-room),
.mag-article :deep(.flow-room),
.mag-article :deep(.diverge-room) {
  max-width: 1400px;
  margin: 0 auto;
  padding: 8px 34px 0;
}

/* 翻页：克制 300ms */
.mag-page-enter-active {
  transition: opacity 0.34s cubic-bezier(0.2, 0.7, 0.2, 1),
              transform 0.34s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.mag-page-leave-active { transition: opacity 0.18s ease, transform 0.18s ease; }
.mag-page-enter-from { opacity: 0; transform: translateX(22px); }
.mag-page-leave-to { opacity: 0; transform: translateX(-12px); }

/* ============ 页脚影评流 ============ */
.mag__stream {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 18px;
  height: 42px;
  padding: 0 34px;
  border-top: 1px solid rgba(107, 78, 46, 0.25);
  background: #2E2419;
  overflow: hidden;
}
.mag__stream-label {
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 1.4px;
  color: #E8B98B;
}
.mag__stream-track { flex: 1; overflow: hidden; }
.mag__stream-inner {
  display: flex;
  gap: 30px;
  width: max-content;
  animation: mag-stream linear infinite;
}
@keyframes mag-stream { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.mag__chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: #D9CBB2;
  white-space: nowrap;
}
.mag__chip i {
  font-style: normal;
  font-size: 9.5px;
  padding: 2px 7px;
  border-radius: 10px;
  background: rgba(194, 65, 12, 0.25);
  color: #F0A87E;
}
.mag__chip i.is-neg { background: rgba(245, 234, 212, 0.12); color: #B8A98F; }
.mag__chip b { color: #F2D9B0; }

@media (prefers-reduced-motion: reduce) {
  .mag__stream-inner { animation: none; }
  .mag-page-enter-active, .mag-page-leave-active { transition: none; }
  .explore-cell, .glance-card, .cover-cta { transition: none; }
}

/* 窄屏：双页堆叠 */
@media (max-width: 1100px) {
  .mag__masthead { padding: 0 20px; height: 52px; }
  .mag__brand-en, .mag__issue { display: none; }
  .mag-cover { padding: 12px 14px; }
  .mag-spread { grid-template-columns: 1fr; }
  .mag-spread::before { display: none; }
  .mag-page-left, .mag-page-right { padding: 22px 20px; }
  .cover-title { font-size: clamp(48px, 11vw, 78px); }
  .cover-story { grid-template-columns: 1fr; }
  .cover-visual { min-height: 200px; }
  .cover-explore__grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .glance-grid { grid-template-columns: 1fr; }
  .mag-article__nav { padding: 10px 18px; }
  .mag-article :deep(.box-stage),
  .mag-article :deep(.rank-room),
  .mag-article :deep(.flow-room),
  .mag-article :deep(.diverge-room) { padding: 8px 16px 0; }
  .mag__stream { padding: 0 18px; }
}
@media (max-width: 620px) {
  .cover-explore__grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mag__totals { font-size: 10px; }
}

/* ============ 书封面：合上的精装书 ============ */
.book-cover {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background:
    radial-gradient(ellipse at 50% 30%, rgba(139, 115, 85, 0.18), transparent 60%),
    linear-gradient(180deg, #E7DECB, #CFC3A8);
}
.book-cover__scene { perspective: 1600px; }
.book-cover__object {
  position: relative;
  width: 340px;
  height: 470px;
  transform-style: preserve-3d;
  transform: rotateY(0deg);
  transition: transform 0.8s cubic-bezier(0.5, 0, 0.2, 1);
  cursor: pointer;
}
.book-cover__object.is-opening { transform: rotateY(-160deg); }
.book-cover__face { position: absolute; inset: 0; backface-visibility: hidden; }
/* 封面正面：精装书皮，深棕 + 烫金 */
.book-cover__face--front {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 36px 28px;
  background:
    linear-gradient(120deg, rgba(255, 244, 214, 0.06), transparent 40%),
    linear-gradient(160deg, #4A3826, #33261A 70%);
  border: 1px solid rgba(166, 124, 46, 0.5);
  box-shadow:
    inset 0 0 0 1px rgba(0, 0, 0, 0.3),
    inset 0 0 60px rgba(0, 0, 0, 0.4),
    0 24px 70px rgba(40, 28, 16, 0.5);
  color: #E8D5A8;
  text-align: center;
  border-radius: 3px 10px 10px 3px;
}
.book-cover__face--front::before {
  content: '';
  position: absolute;
  inset: 12px;
  border: 1px solid rgba(166, 124, 46, 0.55);
  border-radius: 2px;
  pointer-events: none;
}
.book-cover__kicker {
  font-family: 'Orbitron', sans-serif;
  font-size: 9px;
  letter-spacing: 0.34em;
  color: rgba(196, 164, 96, 0.85);
}
.book-cover__title {
  font-family: Georgia, 'Noto Serif SC', serif;
  font-size: 44px;
  line-height: 1.15;
  font-weight: 700;
  color: #E8D5A8;
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.4);
}
.book-cover__title em { font-style: normal; color: #C4A460; }
.book-cover__sub {
  font-family: 'Noto Serif SC', 'Songti SC', 'Microsoft YaHei', serif;
  font-size: 13px;
  letter-spacing: 0.22em;
  color: rgba(232, 213, 168, 0.72);
}
.book-cover__hint {
  margin-top: 22px;
  font-size: 11px;
  letter-spacing: 0.18em;
  color: rgba(232, 213, 168, 0.55);
  animation: book-hint-pulse 2.2s ease-in-out infinite;
}
@keyframes book-hint-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.95; }
}
/* 书脊（左缘）与封底 */
.book-cover__face--spine {
  width: 34px;
  left: -17px;
  transform: rotateY(90deg);
  background: linear-gradient(180deg, #3A2C1E, #2A1F14);
  border: 1px solid rgba(166, 124, 46, 0.35);
}
.book-cover__face--back {
  transform: rotateY(180deg);
  background: linear-gradient(160deg, #3A2C1E, #2A1F14);
  border: 1px solid rgba(166, 124, 46, 0.35);
  border-radius: 10px 3px 3px 10px;
}
/* 封面翻开后淡出卸载 */
.book-cover-leave-active { transition: opacity 0.4s ease 0.35s; }
.book-cover-leave-to { opacity: 0; }

/* ============ 页脚页码（书的左右页） ============ */
.mag-page-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 22px;
  padding-top: 10px;
  border-top: 1px solid rgba(139, 107, 71, 0.25);
  font-size: 9.5px;
  letter-spacing: 0.14em;
  color: rgba(125, 107, 82, 0.7);
}
.mag-page-footer b {
  font-family: Georgia, serif;
  font-size: 13px;
  color: #8B4513;
}
.mag-page-footer--left b { order: -1; margin-right: 10px; }
.mag-page-footer--right b { order: 1; margin-left: 10px; }

/* ============ 纸张厚度：左右页外缘层叠纸边 ============ */
.mag-page-left { box-shadow: inset -14px 0 18px -14px rgba(60, 40, 22, 0.28); }
.mag-page-right { box-shadow: inset 14px 0 18px -14px rgba(60, 40, 22, 0.28); }

/* ============ 翻页动画：纸张翻转感 ============ */
.mag-page-enter-active { transition: opacity 0.34s ease 0.05s, transform 0.34s cubic-bezier(0.3, 0.7, 0.3, 1) 0.05s; }
.mag-page-leave-active { transition: opacity 0.26s ease, transform 0.26s cubic-bezier(0.5, 0, 0.6, 1); }
.mag-page-enter-from { opacity: 0; transform: perspective(1400px) rotateY(-9deg); transform-origin: left center; }
.mag-page-leave-to { opacity: 0; transform: perspective(1400px) rotateY(9deg); transform-origin: right center; }
</style>
