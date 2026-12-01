<template>
  <!--
    ============================================================
    影评洞察 · 一本可以翻的「数据年鉴」
    ------------------------------------------------------------
    翻页壳改用开源库 StPageFlip（MIT, npm: page-flip）实现：软页
    折角、动态内外阴影、拖拽/滑动翻页都由库负责，不再手写
    rotateY sheet；业务内容与交互仍全部保留在本页内。

    结构：20 个单页交给 PageFlip 排成跨页 ——
      页 0 卷首 / 页 1 扉页目录 / 页 2..17 八章左右页 /
      页 18 版权页 / 页 19 空白衬页。
      第 k 次翻页后的跨页 = (页 2k, 页 2k+1)，恰好是第 k 章。

    翻页交互：库自带书角拖拽/滑动；悬浮箭头、键盘 ←/→、目录跳转
    仍调用同一套 PageFlip 状态，深链 ?article=xxx 直达对应跨页。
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
        <!-- 唯一入口：角色对谈抽屉。全书只此一个，书页本身不改版式 -->
        <button type="button" class="book__talk-entry" aria-label="打开角色对谈" @click="talkOpen = true">
          <span class="book__talk-dot" aria-hidden="true" />
          角色对谈
        </button>
      </div>
    </header>

    <!-- ============ 书台 ============ -->
    <main class="book__stage">
      <div class="book__scaler" :style="{ transform: `scale(${scale})` }">
        <!-- PageFlip 会接管这个容器，把 20 个单页排成可读的跨页 -->
        <div ref="flipHost" class="flip-host" :class="{ 'is-ready': bookOpened }">
          <div
            v-for="(spec, i) in bookPages"
            :key="'page-' + i"
            :ref="(el) => setPageEl(el, i)"
            class="flip-page"
          >
            <component
              :is="specComp(spec)"
              v-if="specComp(spec)"
              :chapter="spec.chapter"
              :data="data"
              :page-no="spec.pageNo || 0"
              @jump="jumpTo"
            />
          </div>
          <!-- 书脊分界：只做视觉层，pointer-events:none 不挡书角拖拽与图表点击 -->
          <span class="book__spine" aria-hidden="true" />
        </div>
      </div>

      <!-- 悬浮翻页按钮 -->
      <button type="button" class="book__nav book__nav--prev" :disabled="!bookOpened || flips === 0" aria-label="上一页" @click="flipBack">‹</button>
      <button type="button" class="book__nav book__nav--next" :disabled="!bookOpened || flips === SPREAD_COUNT" aria-label="下一页" @click="flipNext">›</button>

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

    <!-- ============ 角色对谈（唯一入口在报头，抽屉挂在书外） ============ -->
    <CharacterChat
      v-if="bookOpened"
      :open="talkOpen"
      :movies="data.movies"
      :polarizing="data.polarizing?.items || []"
      :voice-pick="ui.voicePick"
      @close="talkOpen = false"
    />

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
import { PageFlip } from 'page-flip'
import { api } from '../api'
import RollingNumber from '../components/screen/RollingNumber.vue'
import FrontPage from '../components/mag/pages/FrontPage.vue'
import FrontMatter from '../components/mag/pages/FrontMatter.vue'
import ColophonPage from '../components/mag/pages/ColophonPage.vue'
import MagChapterLeft from '../components/mag/MagChapterLeft.vue'
import MagChapterRight from '../components/mag/MagChapterRight.vue'
import CharacterChat from '../components/mag/CharacterChat.vue'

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

const SPREAD_COUNT = 9          // 跨页数：卷首跨页 + 8 章 + 版权页
const PAGE_COUNT = SPREAD_COUNT * 2 + 2 // 首尾各一张衬页，共 20 个单页

/* ---------- 书开合 ---------- */
const bookOpened = ref(false)
const bookOpening = ref(false)
function openBook() {
  if (bookOpening.value) return
  bookOpening.value = true
  setTimeout(() => { bookOpened.value = true; bookOpening.value = false }, 850)
}

/* ---------- PageFlip 翻页状态 ---------- */
const flipHost = ref(null)
const pageEls = []
let pageFlip = null
const flips = ref(0) // 已翻过的跨页数 0..9，左页下标 = flips * 2

function setPageEl(el, i) {
  if (el) pageEls[i] = el
}

/* 20 个单页：0 卷首 / 1 扉页 / 2..17 八章 / 18 版权页 / 19 空白衬页 */
const bookPages = [
  { kind: 'matter', pageNo: 0 },
  { kind: 'front', pageNo: 1 },
  ...Array.from({ length: 16 }, (_, i) => {
    const spec = pageSpec(i + 2)
    return spec ? { ...spec, pageNo: i + 2 } : { kind: 'blank', pageNo: 0 }
  }),
  { kind: 'colophon', pageNo: 18 },
  { kind: 'blank', pageNo: 0 },
]

function initPageFlip(startPage = 0) {
  if (!flipHost.value || pageFlip) return
  const items = pageEls.filter(Boolean)
  if (items.length !== PAGE_COUNT) return

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  pageFlip = new PageFlip(flipHost.value, {
    width: 710,
    height: 900,
    size: 'fixed',
    autoSize: false,
    usePortrait: false,
    showCover: false,
    startPage,
    drawShadow: true,
    flippingTime: reduceMotion ? 1 : 820,
    maxShadowOpacity: 0.72,
    mobileScrollSupport: true,
    clickEventForward: true,
    useMouseEvents: true,
    disableFlipByClick: true,
    showPageCorners: true,
    swipeDistance: 36,
  })
  pageFlip.on('flip', (e) => {
    const idx = typeof e?.data === 'number' ? e.data : pageFlip.getCurrentPageIndex()
    flips.value = Math.max(0, Math.min(SPREAD_COUNT, Math.floor(idx / 2)))
  })
  pageFlip.loadFromHTML(items)
  flips.value = Math.floor(startPage / 2)
}

/* 库把「点整页翻页」关掉了以保护图表点击；程序化翻页时临时放行 */
function animateFlip(action) {
  if (!pageFlip) return
  const setting = pageFlip.getSettings()
  const old = setting.disableFlipByClick
  setting.disableFlipByClick = false
  action()
  setting.disableFlipByClick = old
}
function flipNext() { animateFlip(() => pageFlip.flipNext()) }
function flipBack() { animateFlip(() => pageFlip.flipPrev()) }
function jumpTo(target) {
  const t = Math.max(0, Math.min(SPREAD_COUNT, Number(target) || 0))
  if (!pageFlip) { flips.value = t; return }
  pageFlip.turnToPage(t * 2) // 目录直达不做连续动画，避免长距离翻阅卡顿
  flips.value = t
}

/* 单页组件映射 */
function specComp(spec) {
  if (!spec) return null
  if (spec.kind === 'matter') return FrontMatter
  if (spec.kind === 'front') return FrontPage
  if (spec.kind === 'colophon') return ColophonPage
  if (spec.kind === 'blank') return null
  return spec.kind === 'chapter-left' ? MagChapterLeft : MagChapterRight
}

/* 进度点：扉页(0) + 8 章 + 版权页(9) */
const dotItems = computed(() => [
  { key: 'front', no: '封', zh: '目录', flips: 0 },
  ...CHAPTERS.map((c, i) => ({ key: c.key, no: c.no, zh: c.zh, flips: i + 1 })),
  { key: 'colophon', no: '尾', zh: '版权页', flips: SPREAD_COUNT },
])
const activeDot = computed(() => flips.value)

/* ---------- 缩放：基准 1440×920，整体等比缩放适配窗口 ---------- */
const scale = ref(1)
function fitScale() {
  // 全局导航 60 + 报头 46 + 影评流 34；书页按剩余高度撑满但不裁切
  const w = (window.innerWidth - 48) / 1440
  const h = (window.innerHeight - 140) / 920
  scale.value = Math.max(0.42, Math.min(1.12, w, h))
}

/* ---------- 角色对谈抽屉 ---------- */
const talkOpen = ref(false)

/* ---------- 键盘 ---------- */
function onKey(e) {
  // 抽屉打开时把键盘让给它（Esc 由抽屉自己处理），避免打字/选项触发翻页
  if (talkOpen.value) return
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
  boxYear: null, boxPick: null, genre: null, decade: null,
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
  const startPage = idx >= 0 ? (idx + 1) * 2 : 0 // 深链直达：左页下标落在对应跨页
  if (idx >= 0) bookOpened.value = true
  await nextTick()
  initPageFlip(startPage)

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
  if (pageFlip) {
    try { pageFlip.ui?.removeHandlers?.() } catch { /* 库内部实现变化时忽略 */ }
    try { pageFlip.destroy() } catch { /* 组件卸载时 DOM 可能已移除 */ }
    pageFlip = null
  }
})
</script>

<style scoped>
/* ============ 书壳 ============ */
.book {
  position: relative;
  /* 导航栏常驻，.app-main 已经是扣除 60px 导航后的一屏；不能再用 100vh 叠加 */
  height: 100%;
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
  height: 46px;
  padding: 0 28px;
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
/* 唯一入口：棕金描边胶囊，深底上清楚但不抢正文 */
.book__talk-entry {
  display: inline-flex; align-items: center; gap: 8px;
  flex: 0 0 auto;
  padding: 7px 16px;
  border: 1px solid rgba(240, 184, 138, 0.55);
  border-radius: 999px;
  background: rgba(240, 184, 138, 0.08);
  color: #F0B88A;
  font-size: 12px; letter-spacing: 1px;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}
.book__talk-entry:hover, .book__talk-entry:focus-visible {
  background: #F0B88A; color: #2E2419; outline: none;
}
.book__talk-dot {
  width: 6px; height: 6px; border-radius: 50%;
  background: currentColor;
  box-shadow: 0 0 0 3px rgba(240, 184, 138, 0.18);
}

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
/* ============ StPageFlip 容器与单页 ============ */
.flip-host {
  position: relative;
  width: 1440px;
  height: 920px;
  opacity: 0;
  transition: opacity 0.5s ease 0.15s;
}
.flip-host.is-ready { opacity: 1; }

/* PageFlip 会把单页移进自己的 .stf__block；这里只管纸面质感 */
.flip-page {
  box-sizing: border-box;
  background:
    repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 107, 71, 0.028) 31px 32px),
    #FBF6E9;
  overflow: hidden;
}
.flip-page.--left {
  border-radius: 4px 0 0 4px;
  box-shadow: inset -14px 0 22px -16px rgba(60, 40, 22, 0.32);
}
.flip-page.--right {
  border-radius: 0 4px 4px 0;
  box-shadow: inset 14px 0 22px -16px rgba(60, 40, 22, 0.32);
}

/* 中心书脊：跨越静态页与翻页动画，始终给出明确的左右分界 */
.book__spine {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 26px;
  transform: translateX(-50%);
  z-index: 40;
  pointer-events: none;
  background:
    linear-gradient(90deg,
      rgba(63, 43, 25, 0) 0%,
      rgba(63, 43, 25, 0.12) 28%,
      rgba(63, 43, 25, 0.2) 50%,
      rgba(63, 43, 25, 0.12) 72%,
      rgba(63, 43, 25, 0) 100%);
}
.book__spine::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  background: rgba(63, 43, 25, 0.28);
}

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
  height: 34px;
  padding: 0 28px;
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
  .flip-host { transition: none; }
  .book-cover__hint { animation: none; }
}
</style>
