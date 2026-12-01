<template>
  <!--
    ============================================================
    影评洞察 · 一本可以翻的「数据年鉴」（2026-12-01 结构性重做）
    ------------------------------------------------------------
    用户定调：整体像一本书一样翻页，翻到不同页 = 不同数据大屏；
    不要页面跳转；像看杂志；高级；数据动态 + 真实交互；数字必须
    来自爬虫数据的真实分析。

    结构：18 个半页 / 9 张 sheet，全部页面都渲染在 sheet 正/背面 ——
      页 1（扉页目录） = sheet0 正面；页 2/3（第 1 章 左/右）= sheet0 背面 /
      sheet1 正面；…… 页 17（第 8 章右）= sheet8 正面；页 18（版权页）=
      sheet8 背面。翻 k 次后的跨页 = (页 2k 左, 页 2k+1 右)，即第 k 章。
      显隐完全交给 backface-visibility + rotateY，无需按页条件渲染。

    翻页交互：目录点击连续翻页直达；左右书角卷曲点击；悬浮箭头；
    键盘 ←/→；全部停留在本页内，无路由跳转。
    篇章页间联动（选年/选类型/选导演/选地区/选片）走 provide 的 ui。
    所有数字来自后端现算接口（sentiment/trends/matrix/box-office/
    douban/polarizing/regions/correlations/flows），不硬编码。
    ============================================================
  -->
  <div ref="root" class="book">
    <!-- ============ 精装书封面（合盖 → 点击翻开） ============ -->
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

    <!-- ============ 报头 ============ -->
    <header class="book__masthead">
      <div class="book__brand">
        <span class="book__brand-cn">影评洞察</span>
        <span class="book__brand-rule" aria-hidden="true" />
        <span class="book__brand-en">MOVIE BOX · DATA ANNUAL</span>
      </div>
      <div class="book__masthead-right">
        <span class="book__totals">
          影评 <b><RollingNumber :value="data.sentiment?.total || 0" :duration="1400" /></b> 条
          <i aria-hidden="true">·</i>
          影片 <b><RollingNumber :value="data.trends?.total_movies || 0" :duration="1200" /></b> 部
        </span>
      </div>
    </header>

    <!-- ============ 书台 ============ -->
    <main class="book__stage">
      <div class="book__scaler" :style="{ transform: `scale(${scale})` }">
        <div class="book__object" :class="{ 'is-ready': bookOpened, 'is-fastflip': fastFlip }">
          <!-- 书底衬：左衬板放卷首页（翻页后被纸页自然盖住），右衬板纯内衬纸 -->
          <div class="book__board book__board--left">
            <FrontMatter v-if="bookOpened" />
          </div>
          <div class="book__board book__board--right" aria-hidden="true" />

          <!-- 翻动层：9 张 sheet，正/背面 = 相邻两个页码 -->
          <div
            v-for="i in SHEET_COUNT"
            :key="'sheet' + (i - 1)"
            class="sheet"
            :class="{ 'is-flipped': isFlipped(i - 1), 'is-anim': animSheet === i - 1 }"
            :style="{ zIndex: sheetZ(i - 1) }"
            @transitionend.self="onFlipEnd"
          >
            <div class="sheet__face sheet__face--front">
              <component
                :is="frontComp(i - 1)"
                v-if="frontComp(i - 1)"
                :chapter="frontChapter(i - 1)"
                :data="data"
                :page-no="2 * (i - 1) + 1"
                @jump="jumpTo"
              />
            </div>
            <div class="sheet__face sheet__face--back">
              <component
                :is="backComp(i - 1)"
                v-if="backComp(i - 1)"
                :chapter="backChapter(i - 1)"
                :data="data"
                :page-no="2 * (i - 1) + 2"
                @jump="jumpTo"
              />
            </div>
            <span class="sheet__shade sheet__shade--front" aria-hidden="true" />
            <span class="sheet__shade sheet__shade--back" aria-hidden="true" />
          </div>

          <!-- 书脊阴影 -->
          <span class="book__gutter" aria-hidden="true" />

          <!-- 翻页书角 -->
          <button
            v-if="bookOpened && flips > 0 && !animBusy"
            type="button"
            class="book__curl book__curl--left"
            aria-label="上一页"
            @click="flipBack"
          />
          <button
            v-if="bookOpened && flips < SHEET_COUNT && !animBusy"
            type="button"
            class="book__curl book__curl--right"
            aria-label="下一页"
            @click="flipNext"
          />
        </div>
      </div>

      <!-- 悬浮翻页按钮 -->
      <button type="button" class="book__nav book__nav--prev" :disabled="!bookOpened || flips === 0 || animBusy" aria-label="上一页" @click="flipBack">‹</button>
      <button type="button" class="book__nav book__nav--next" :disabled="!bookOpened || flips === SHEET_COUNT || animBusy" aria-label="下一页" @click="flipNext">›</button>

      <!-- 进度点 -->
      <nav v-if="bookOpened" class="book__dots" aria-label="篇章进度">
        <button
          v-for="(c, idx) in dotItems"
          :key="c.key"
          type="button"
          class="book__dot"
          :class="{ 'is-on': idx === activeDot }"
          :aria-label="c.zh"
          @click="jumpTo(c.flips)"
        >
          <i>{{ c.no }}</i><span>{{ c.zh }}</span>
        </button>
      </nav>
    </main>

    <!-- ============ 页脚：真实影评流 ============ -->
    <footer class="book__stream">
      <div class="book__stream-label">读者来信 · 真实影评</div>
      <div class="book__stream-track">
        <div class="book__stream-inner" :style="{ animationDuration: streamDur }">
          <span v-for="(c, i) in loopChips" :key="'s' + i" class="book__chip">
            <i :class="c.tone === 'neg' ? 'is-neg' : 'is-pos'">{{ c.tone === 'neg' ? '差评' : '好评' }}</i>
            <b v-if="c.title">《{{ c.title }}》</b>{{ c.text }}
          </span>
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, reactive, ref, watch } from 'vue'
import { api } from '../api'
import RollingNumber from '../components/screen/RollingNumber.vue'
import FrontPage from '../components/mag/pages/FrontPage.vue'
import FrontMatter from '../components/mag/pages/FrontMatter.vue'
import ColophonPage from '../components/mag/pages/ColophonPage.vue'
import MagChapterLeft from '../components/mag/MagChapterLeft.vue'
import MagChapterRight from '../components/mag/MagChapterRight.vue'

/* ---------- 篇章目录（第 k 章 = 页 2k 左 / 页 2k+1 右） ---------- */
const CHAPTERS = [
  { key: 'box',      no: '01', zh: '票房趋势', en: 'Box Office',    icon: '🎬',
    lead: '把全球票房按年摊开：峰值出现在哪一年，头部影片拿走了多大一块，点一点年份就能看到该年的头部选手。' },
  { key: 'rank',     no: '02', zh: '类型口碑', en: 'Genre Ratings', icon: '★',
    lead: '哪些类型平均分最高？把每个类型在各年代的口碑排成名次，就能看到谁在登顶、谁在滑落。' },
  { key: 'flow',     no: '03', zh: '年代流向', en: 'Era Flow',      icon: '🌊',
    lead: '影片产量与口碑随年代的涨落，以及「类型 × 年代」的热力分布——哪些格子被填得最深。' },
  { key: 'diverge',  no: '04', zh: '平台分歧', en: 'Score Gap',     icon: '⚖',
    lead: '同一部片，TMDB 与豆瓣各打多少分？偏离对角线越远，东西方口味的分野越大。' },
  { key: 'director', no: '05', zh: '导演口碑', en: 'Directors',     icon: '🎥',
    lead: '按作品均分排出的导演榜，点一位导演，右页展开他的作品谱系与星级。' },
  { key: 'regions',  no: '06', zh: '地区市场', en: 'Regions',       icon: '🌍',
    lead: '主出品国的产量与口碑对照：谁是产量王，谁用更少的片子换来了更高的均分。' },
  { key: 'roi',      no: '07', zh: '投资回报', en: 'ROI',           icon: '📈',
    lead: '预算和票房到底相不相干？逐片散点加回归线说话，再看各类型 ROI 的四分位分布。' },
  { key: 'voices',   no: '08', zh: '读者之声', en: 'Reader Voices', icon: '✍',
    lead: '五万条真实影评的情感分布，以及观众分歧最大的那些片子——好评与差评原声并存。' },
]

/* 页码 → 页面规格：1 扉页 / 18 版权页 / 偶数 2k = 第 k 章左页 / 奇数 2k+1 = 第 k 章右页 */
function pageSpec(pageNo) {
  if (pageNo === 1) return { kind: 'front' }
  if (pageNo === 18) return { kind: 'colophon' }
  if (pageNo >= 2 && pageNo <= 17) {
    if (pageNo % 2 === 0) {
      const ch = CHAPTERS[pageNo / 2 - 1]
      return ch ? { kind: 'chapter-left', chapter: ch } : null
    }
    const ch = CHAPTERS[(pageNo - 1) / 2 - 1]
    return ch ? { kind: 'chapter-right', chapter: ch } : null
  }
  return null
}

const SHEET_COUNT = 9

/* ---------- 书开合 ---------- */
const bookOpened = ref(false)
const bookOpening = ref(false)
function openBook() {
  if (bookOpening.value) return
  bookOpening.value = true
  setTimeout(() => { bookOpened.value = true; bookOpening.value = false }, 850)
}

/* ---------- 翻页状态机 ---------- */
const flips = ref(0)          // 已完成的翻转数 0..9
const animSheet = ref(-1)     // 正在动画的 sheet
const animTo = ref(0)         // 动画目标角度：-180 前翻 / 0 回翻
const animBusy = computed(() => animSheet.value !== -1)

function isFlipped(i) {
  if (i === animSheet.value) return animTo.value === -180
  return i < flips.value
}
function sheetZ(i) {
  if (i === animSheet.value) return 300
  // 右叠（未翻）：sheet flips 在最上；左叠（已翻）：后翻的在上
  return i < flips.value ? i + 1 : 2 * SHEET_COUNT - i
}
function onFlipEnd(e) {
  if (e.propertyName !== 'transform') return
  if (animSheet.value < 0) return
  flips.value += animTo.value === -180 ? 1 : -1
  animSheet.value = -1
}
function flipNext() {
  if (animBusy.value || flips.value >= SHEET_COUNT) return
  animSheet.value = flips.value
  animTo.value = -180
}
function flipBack() {
  if (animBusy.value || flips.value <= 0) return
  animSheet.value = flips.value - 1
  animTo.value = 0
}
/* 目录/进度点直达：连续逐张翻，保留翻阅感；跨 3 页以上切快翻 */
let jumpTimer = null
const fastFlip = ref(false)
function jumpTo(target) {
  const t = Math.max(0, Math.min(SHEET_COUNT, target))
  if (animBusy.value || t === flips.value) return
  clearInterval(jumpTimer)
  fastFlip.value = Math.abs(t - flips.value) >= 3
  jumpTimer = setInterval(() => {
    if (animBusy.value) return
    if (flips.value === t) {
      clearInterval(jumpTimer)
      fastFlip.value = false
      return
    }
    if (flips.value < t) flipNext()
    else flipBack()
  }, fastFlip.value ? 120 : 430)
}
onBeforeUnmount(() => clearInterval(jumpTimer))

/* sheet 正背面组件 */
function specComp(spec) {
  if (!spec) return null
  if (spec.kind === 'front') return FrontPage
  if (spec.kind === 'colophon') return ColophonPage
  return spec.kind === 'chapter-left' ? MagChapterLeft : MagChapterRight
}
function frontSpec(i) { return pageSpec(2 * i + 1) }
function backSpec(i) { return pageSpec(2 * i + 2) }
function frontComp(i) { return specComp(frontSpec(i)) }
function backComp(i) { return specComp(backSpec(i)) }
function frontChapter(i) { return frontSpec(i)?.chapter || null }
function backChapter(i) { return backSpec(i)?.chapter || null }

/* 进度点：扉页(0) + 8 章 + 版权页(9) */
const dotItems = computed(() => [
  { key: 'front', no: '封', zh: '目录', flips: 0 },
  ...CHAPTERS.map((c, i) => ({ key: c.key, no: c.no, zh: c.zh, flips: i + 1 })),
  { key: 'colophon', no: '尾', zh: '版权页', flips: SHEET_COUNT },
])
const activeDot = computed(() => flips.value)

/* ---------- 缩放：基准 1440×920，整体等比缩放适配窗口 ---------- */
const scale = ref(1)
function fitScale() {
  const w = (window.innerWidth - 120) / 1440
  const h = (window.innerHeight - 176) / 920
  scale.value = Math.max(0.4, Math.min(1, w, h))
}

/* ---------- 键盘 ---------- */
function onKey(e) {
  if (!bookOpened.value) return
  if (e.key === 'ArrowRight') flipNext()
  else if (e.key === 'ArrowLeft') flipBack()
}

/* ---------- 真实数据（全部后端现算） ---------- */
const data = reactive({
  movies: [], sentiment: null, trends: null, matrix: null, boxOffice: null,
  douban: null, polarizing: null, regions: null, correlations: null, flows: null,
})
/* 篇章页间联动状态（选中项跨页共享） */
const ui = reactive({
  boxYear: null, boxPick: null, genre: null,
  gapPick: null, director: null, region: null, voicePick: null,
})
provide('mag-ui', ui)
provide('mag-data', data)

/* ---------- 影评流（真实影评，两遍拼接恒速滚动） ---------- */
const reviews = ref([])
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
  for (const ch of t) if (ch >= '一' && ch <= '鿿') n++
  return n / t.length
}
const loopChips = computed(() => {
  const chips = reviews.value.map((r) => ({ title: r.title, text: r.text, tone: r.sentiment === 'negative' ? 'neg' : 'pos' }))
  return chips.length ? [...chips, ...chips] : []
})
const streamDur = ref('160s')
const root = ref(null)
watch(loopChips, async () => {
  await nextTick()
  const track = root.value?.querySelector('.book__stream-inner')
  if (!track) return
  const oneLoop = track.scrollWidth / 2
  if (oneLoop > 0) streamDur.value = `${Math.max(60, Math.round(oneLoop / 45))}s`
}, { flush: 'post' })

/* ---------- 拉取 ---------- */
onMounted(async () => {
  document.body.classList.add('u-body-lock')
  document.documentElement.classList.add('u-body-lock')
  fitScale()
  window.addEventListener('resize', fitScale)
  window.addEventListener('keydown', onKey)

  const q = new URLSearchParams(location.search).get('article')
  const idx = CHAPTERS.findIndex((c) => c.key === q)
  if (idx >= 0) {
    flips.value = idx + 1 // 深链直达：跳过翻页动画
    bookOpened.value = true
  }

  const pages = await Promise.all(
    [1, 2].map((page) => api.searchMovies({ size: 50, sort: 'popularity', with_facets: false, page }).catch(() => null)),
  )
  const seen = new Set()
  const all = []
  for (const r of pages) for (const m of r?.hits || []) {
    if (seen.has(m.movie_id)) continue
    seen.add(m.movie_id)
    all.push(m)
  }
  data.movies = all

  api.sentimentStats().then((d) => { data.sentiment = d }).catch(() => {})
  api.trends().then((d) => { data.trends = d }).catch(() => {})
  api.matrix().then((d) => { data.matrix = d }).catch(() => {})
  api.boxOffice(24).then((d) => { data.boxOffice = d }).catch(() => {})
  api.doubanInsights().then((d) => { data.douban = d }).catch(() => {})
  api.polarizing().then((d) => { data.polarizing = d }).catch(() => {})
  api.regions().then((d) => { data.regions = d }).catch(() => {})
  api.correlations().then((d) => { data.correlations = d }).catch(() => {})
  api.flows().then((d) => { data.flows = d }).catch(() => {})

  try {
    const revPages = await Promise.all(
      [1, 2].map((page) => api.searchReviews({ q: null, lang: 'zh', size: 50, sort: 'relevance', with_facets: false, page }).catch(() => null)),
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
  window.removeEventListener('resize', fitScale)
  window.removeEventListener('keydown', onKey)
  clearInterval(jumpTimer)
})
</script>

<style scoped>
/* ============ 书壳 ============ */
.book {
  position: relative;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(ellipse at 50% 0%, rgba(139, 115, 85, 0.14), transparent 55%),
    linear-gradient(180deg, #E9DFC9, #D8CBB0);
  color: #33291C;
  overflow: hidden;
}
.book__masthead {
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
.book__brand { display: flex; align-items: center; gap: 14px; }
.book__brand-cn { font-family: Georgia, 'Songti SC', serif; font-size: 21px; font-weight: 700; letter-spacing: 3px; }
.book__brand-rule { width: 1px; height: 18px; background: rgba(245, 234, 212, 0.35); }
.book__brand-en { font-family: 'Orbitron', sans-serif; font-size: 9.5px; letter-spacing: 2.4px; opacity: 0.75; }
.book__masthead-right { display: flex; align-items: center; gap: 26px; }
.book__totals { font-size: 12px; letter-spacing: 0.5px; }
.book__totals b { color: #F0B88A; font-family: Georgia, serif; font-size: 16px; margin: 0 2px; }
.book__totals i { margin: 0 8px; font-style: normal; opacity: 0.4; }

/* ============ 书台 ============ */
.book__stage {
  flex: 1 1 auto;
  min-height: 0;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
}
.book__scaler {
  width: 1440px;
  height: 920px;
  flex: 0 0 auto;
  transform-origin: center center;
}
.book__object {
  position: relative;
  width: 1440px;
  height: 920px;
  perspective: 3400px;
  opacity: 0;
  transition: opacity 0.5s ease 0.15s;
}
.book__object.is-ready { opacity: 1; }

/* 空页侧的内衬纸 */
.book__board {
  position: absolute;
  top: 10px;
  bottom: 10px;
  width: 710px;
  background:
    repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 107, 71, 0.03) 31px 32px),
    #F3EAD6;
  box-shadow: inset 0 0 40px rgba(60, 40, 22, 0.18);
}
.book__board--left { left: 10px; border-radius: 4px 0 0 4px; }
.book__board--right { right: 10px; border-radius: 0 4px 4px 0; }

/* 书脊阴影 */
.book__gutter {
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 50%;
  width: 36px;
  transform: translateX(-50%);
  background: linear-gradient(90deg, transparent, rgba(60, 40, 22, 0.13) 42%, rgba(60, 40, 22, 0.17) 50%, rgba(60, 40, 22, 0.13) 58%, transparent);
  pointer-events: none;
  z-index: 280;
}

/* ============ sheet（翻动的纸页） ============ */
.sheet {
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 50%;
  width: 710px;
  transform-style: preserve-3d;
  transform-origin: left center; /* 以书脊为轴翻动 */
  transform: rotateY(0deg);
  transition: transform 0.9s cubic-bezier(0.42, 0.05, 0.25, 1);
  will-change: transform;
}
.sheet.is-flipped { transform: rotateY(-180deg); }
.book__object.is-fastflip .sheet { transition-duration: 0.38s; }
.book__object.is-fastflip .sheet__shade { transition-duration: 0.38s; }
.sheet__face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  background: #FBF6E9;
  overflow: hidden;
}
.sheet__face--front { border-radius: 0 4px 4px 0; box-shadow: inset 14px 0 22px -16px rgba(60, 40, 22, 0.32); }
.sheet__face--back {
  transform: rotateY(180deg);
  border-radius: 4px 0 0 4px;
  box-shadow: inset -14px 0 22px -16px rgba(60, 40, 22, 0.32);
}
/* 翻动时的动态阴影 */
.sheet__shade {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.9s ease;
}
.sheet__shade--front { background: linear-gradient(90deg, rgba(40, 26, 14, 0.3), transparent 42%); }
.sheet__shade--back {
  background: linear-gradient(-90deg, rgba(40, 26, 14, 0.3), transparent 42%);
  transform: rotateY(180deg);
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.sheet.is-anim .sheet__shade--front { opacity: 1; }
.sheet.is-anim.is-flipped .sheet__shade--front { opacity: 0; }
.sheet.is-anim .sheet__shade--back { opacity: 0; }
.sheet.is-anim.is-flipped .sheet__shade--back { opacity: 1; }

/* ============ 翻页书角 ============ */
.book__curl {
  position: absolute;
  bottom: 10px;
  width: 72px;
  height: 72px;
  border: none;
  background: transparent;
  cursor: pointer;
  z-index: 320;
  transition: filter 0.2s ease;
}
.book__curl--left {
  left: 10px;
  background: linear-gradient(45deg, rgba(58, 42, 26, 0) 49%, #D9CBAE 50%, #FBF6E9 76%, #EFE3C8 100%);
  border-radius: 0 0 0 4px;
  box-shadow: 6px -6px 14px -8px rgba(58, 42, 26, 0.4);
}
.book__curl--right {
  right: 10px;
  background: linear-gradient(-45deg, rgba(58, 42, 26, 0) 49%, #D9CBAE 50%, #FBF6E9 76%, #EFE3C8 100%);
  border-radius: 0 0 4px 0;
  box-shadow: -6px -6px 14px -8px rgba(58, 42, 26, 0.4);
}
.book__curl:hover { filter: brightness(0.95); }

/* 悬浮翻页按钮 */
.book__nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 30;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  border: 1px solid rgba(107, 78, 46, 0.4);
  background: rgba(251, 246, 233, 0.92);
  color: #8B4513;
  font-size: 26px;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(58, 42, 26, 0.25);
  transition: background 0.2s ease, color 0.2s ease, opacity 0.2s ease;
}
.book__nav:hover:not(:disabled) { background: #A63030; color: #FFF6E6; }
.book__nav:disabled { opacity: 0.3; cursor: default; }
.book__nav--prev { left: 14px; }
.book__nav--next { right: 14px; }

/* 进度点 */
.book__dots {
  position: absolute;
  bottom: 8px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  gap: 3px;
  padding: 5px 10px;
  border-radius: 20px;
  background: rgba(46, 36, 25, 0.85);
  backdrop-filter: blur(4px);
  max-width: 96vw;
  overflow-x: auto;
  scrollbar-width: none;
}
.book__dots::-webkit-scrollbar { display: none; }
.book__dot {
  display: flex;
  align-items: center;
  gap: 5px;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 3px 7px;
  border-radius: 12px;
  white-space: nowrap;
  transition: background 0.2s ease;
}
.book__dot i { font-style: normal; font-family: 'Orbitron', sans-serif; font-size: 8px; color: #B89B6C; }
.book__dot span { font-size: 10.5px; color: #D9CBB2; letter-spacing: 1px; }
.book__dot:hover { background: rgba(245, 234, 212, 0.12); }
.book__dot.is-on { background: #A63030; }
.book__dot.is-on i, .book__dot.is-on span { color: #FFF6E6; }

/* ============ 页脚影评流 ============ */
.book__stream {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 18px;
  height: 42px;
  padding: 0 34px;
  border-top: 1px solid rgba(107, 78, 46, 0.25);
  background: #2E2419;
  overflow: hidden;
  z-index: 6;
}
.book__stream-label {
  flex: 0 0 auto;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 1.4px;
  color: #E8B98B;
}
.book__stream-track { flex: 1; overflow: hidden; }
.book__stream-inner { display: flex; gap: 30px; width: max-content; animation: book-stream linear infinite; }
@keyframes book-stream { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.book__chip { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: #D9CBB2; white-space: nowrap; }
.book__chip i {
  font-style: normal;
  font-size: 9.5px;
  padding: 2px 7px;
  border-radius: 10px;
  background: rgba(194, 65, 12, 0.25);
  color: #F0A87E;
}
.book__chip i.is-neg { background: rgba(245, 234, 212, 0.12); color: #B8A98F; }
.book__chip b { color: #F2D9B0; }

/* ============ 精装书封面 ============ */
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
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.3), inset 0 0 60px rgba(0, 0, 0, 0.4), 0 24px 70px rgba(40, 28, 16, 0.5);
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
.book-cover__kicker { font-family: 'Orbitron', sans-serif; font-size: 9px; letter-spacing: 0.34em; color: rgba(196, 164, 96, 0.85); }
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
@keyframes book-hint-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.95; } }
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
.book-cover-leave-active { transition: opacity 0.4s ease 0.35s; }
.book-cover-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .book__stream-inner { animation: none; }
  .sheet { transition: none; }
  .sheet__shade { transition: none; }
  .book-cover__hint { animation: none; }
}
</style>
