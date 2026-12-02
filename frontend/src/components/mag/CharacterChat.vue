<template>
  <!--
    角色对谈 · 全站唯一入口在报头，这里是唯一浮层。
    硬约束：不新增路由页面、不改书页版式、不编造台词。
    没有 LLM Key 时走「检索式对谈」——角色只负责念出真实影评原文，
    每句话都带 review_id / 来源 / 评分，可逐条核对。
  -->
  <Teleport to="body">
    <Transition name="chat-fade">
      <div v-if="open" class="chat" role="dialog" aria-modal="true" aria-label="角色对谈">
        <div class="chat__scrim" @click="$emit('close')" />
        <section class="chat__panel">
          <header class="chat__head">
            <div class="chat__head-title">
              <span class="chat__kicker">MOVIE BOX · VOICE ROOM</span>
              <h2>角色对谈 <em>Character voices</em></h2>
            </div>
            <button type="button" class="chat__close" aria-label="关闭对谈" @click="$emit('close')">×</button>
          </header>

          <!-- 第一层：选片（带真实评分与海报） -->
          <div class="chat__pick">
            <span class="chat__label">挑一部片</span>
            <div class="chat__films">
              <button
                v-for="m in filmChoices"
                :key="m.movie_id"
                type="button"
                class="chat__film"
                :class="{ 'is-on': m.movie_id === movieId }"
                :title="m.title"
                @click="chooseMovie(m.movie_id)"
              >
                <span
                  class="chat__film-poster"
                  :style="m.poster_url ? { backgroundImage: `url(${m.poster_url})` } : {}"
                />
                <b>{{ m.title }}</b>
                <i v-if="m.review_count">真评 {{ m.review_count }}</i>
              </button>
            </div>
          </div>

          <!-- 第二层：片中人物（TMDB 真实角色名，SillyTavern V3 角色卡） -->
          <div class="chat__roles">
            <span class="chat__label">
              片中人物 · {{ roles.length ? `${roles.length} 位 / TMDB 真实演职员` : '正在翻演职员表…' }}
            </span>
            <div v-if="roles.length" class="chat__role-tabs">
              <button
                v-for="r in roles"
                :key="r.data.name"
                type="button"
                class="chat__role"
                :class="{ 'is-on': character === r.data.name }"
                :title="`${r.data.name} · ${r.data.extensions.actor} 饰`"
                @click="character = r.data.name"
              >
                <b>{{ r.data.name }}</b><span>{{ r.data.extensions.actor }} 饰</span>
              </button>
            </div>
            <p v-else-if="triedRoles && !roles.length" class="chat__no-roles">
              这部片没有可用的角色数据，换一部试试。
            </p>
          </div>

          <!-- 第三层：对谈记录，每条回复都带溯源 -->
          <div ref="logEl" class="chat__log">
            <div class="chat__msg chat__msg--system">
              <p v-if="character">你现在在和「{{ character }}」对话。TA 的身份来自 TMDB 真实演职员表，说的话基于本片真实影评，不编造剧情。</p>
              <p v-else>选一部片、挑一位片中人物，就能和 TA 聊几句。每句话都能追溯到真实影评。</p>
              <span class="chat__source">语料：{{ totalCorpus ? totalCorpus.toLocaleString() : '—' }} 条真实短评 · 逐句可核对</span>
            </div>

            <div v-for="(m, i) in messages" :key="i" class="chat__msg" :class="`chat__msg--${m.from}`">
              <p v-if="m.text" class="chat__bubble">
                {{ m.text }}<span v-if="m.streaming" class="chat__caret" aria-hidden="true" />
              </p>
              <div v-if="m.quotes?.length" class="chat__quotes">
                <blockquote v-for="(q, j) in m.quotes" :key="j" class="chat__quote">
                  <span v-if="q.rating" class="chat__quote-star">★{{ q.rating }}</span>
                  {{ q.text }}
                  <small>来源 {{ q.source || '影评' }} · {{ q.review_id }}</small>
                </blockquote>
              </div>
              <span v-if="m.roleName" class="chat__source">
                {{ m.roleName }} · AI 扮演 · {{ m.mode === 'llm' ? '基于真实影评生成' : '引自真实影评' }}
              </span>
            </div>

            <p v-if="loading" class="chat__loading">正在翻找真实影评…</p>
            <p v-else-if="movieId && !corpus.length && tried" class="chat__loading">
              这部片暂时没有可展示的真实短评，换一部试试。
            </p>
            <p v-if="modeBadge" class="chat__mode">{{ modeBadge }}</p>
          </div>

          <!-- 第四层：快捷问题 + 输入框 -->
          <div class="chat__compose">
            <div class="chat__quick">
              <button v-for="q in QUICK" :key="q" type="button" @click="send(q)">{{ q }}</button>
            </div>
            <form class="chat__form" @submit.prevent="send(draft)">
              <input v-model="draft" type="text" maxlength="120" :placeholder="character ? `问问${character}，比如「你当时在想什么」` : '先选一位片中人物'" aria-label="输入问题" />
              <button type="submit" :disabled="!draft.trim() || !corpus.length || !character">发送</button>
            </form>
            <p class="chat__note">{{ chatMode === 'llm' ? 'AI 扮演片中人物，只基于真实影评作答，可追问、记得你说过的话。' : '检索式对谈：只引用真实句子，不生成新剧情。' }}</p>
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../../api'

const props = defineProps({
  open: { type: Boolean, default: false },
  movies: { type: Array, default: () => [] },
  polarizing: { type: Array, default: () => [] },
  voicePick: { type: String, default: null },
})
const emit = defineEmits(['close'])

const ROLES = [
  { key: 'viewer', name: '观众', desc: '买票进场的人' },
  { key: 'critic', name: '影评人', desc: '写长评的人' },
  { key: 'maker', name: '创作侧', desc: '剧情简介与反馈' },
]
const QUICK = ['这片好看吗？', '大家为什么吵架？', '讲了个什么故事？', '有什么缺点？']

/* 选片：分歧榜优先（有真实短评数量佐证），其余按热门片补齐，去重 */
const filmChoices = computed(() => {
  const seen = new Set()
  const out = []
  for (const p of props.polarizing) {
    if (!p.movie_id || seen.has(p.movie_id)) continue
    seen.add(p.movie_id)
    out.push({ movie_id: p.movie_id, title: p.title || p.title_en || p.movie_id,
      poster_url: p.poster_url, review_count: p.review_count })
  }
  for (const m of props.movies) {
    if (!m.movie_id || seen.has(m.movie_id)) continue
    seen.add(m.movie_id)
    out.push({ movie_id: m.movie_id, title: m.title || m.title_en || m.movie_id,
      poster_url: m.poster_url })
  }
  return out.slice(0, 24)
})

const movieId = ref(null)
const role = ref('incharacter')     // 片中人物模式；旧三视角仅作无角色片的兜底
const character = ref(null)         // 当前片中角色名（TMDB character 字段原文）
const roles = ref([])               // SillyTavern V3 角色卡列表
const draft = ref('')
const messages = ref([])
const corpus = ref([])
const movie = ref(null)
const loading = ref(false)
const tried = ref(false)
const triedRoles = ref(false)
const logEl = ref(null)
const totalCorpus = ref(0)
const chatMode = ref('local') // llm = 大模型流式；local = 检索式（无 Key 自动降级）
const sending = ref(false)
let abortCtl = null
const modeBadge = computed(() => (chatMode.value === 'llm' ? '大模型在线' : ''))

function chooseMovie(id) {
  if (movieId.value === id) return
  movieId.value = id
}
function reset() {
  messages.value = []
  corpus.value = []
  tried.value = false
  movie.value = null
  totalCorpus.value = 0
  if (abortCtl) { abortCtl.abort(); abortCtl = null }
  sending.value = false
}
/* 换角色 = 换人说话，清空对谈（记忆按角色隔离，不串台） */
watch(character, () => {
  messages.value = []
  if (abortCtl) { abortCtl.abort(); abortCtl = null }
  sending.value = false
})

/* 打开时：优先跟着书里已选中的分歧片，否则用分歧榜第一部 */
watch(() => props.open, async (isOpen) => {
  if (!isOpen) return
  if (!movieId.value) {
    const pick = props.voicePick || props.polarizing[0]?.movie_id || filmChoices.value[0]?.movie_id
    if (pick) movieId.value = pick
  }
  try {
    const st = await api.characterStatus()
    chatMode.value = st?.llm ? 'llm' : 'local'
  } catch { chatMode.value = 'local' }
  await nextTick()
  scrollLog()
})

watch(movieId, async (id) => {
  reset()
  roles.value = []
  triedRoles.value = false
  character.value = null
  if (!id) return
  loading.value = true
  movie.value = filmChoices.value.find((m) => m.movie_id === id)
    || props.movies.find((m) => m.movie_id === id)
    || null
  // 角色卡与真实短评并行加载：角色来自 TMDB credits，语料来自 ES
  const rolesReq = api.characterRoles(id)
    .then((res) => { roles.value = res?.roles || [] })
    .catch(() => { roles.value = [] })
    .finally(() => { triedRoles.value = true })
  const voicesReq = api.movieVoices(id, 16)
    .then((res) => {
      corpus.value = res?.items || []
      totalCorpus.value = res?.stats?.total || corpus.value.length
    })
    .catch(() => { corpus.value = [] })
  try {
    await Promise.all([rolesReq, voicesReq])
    if (roles.value.length) character.value = roles.value[0].data.name
  } finally {
    tried.value = true
    loading.value = false
  }
}, { immediate: true })

function onKey(e) {
  if (!props.open || e.key !== 'Escape') return
  e.preventDefault()
  document.activeElement?.blur?.()
  emit('close')
}

watch(() => props.open, (v) => {
  if (v) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => document.removeEventListener('keydown', onKey))

/* ---------- 检索式对谈：问题 → 分类 → 从真实短评里挑原句 ---------- */
function classify(q) {
  if (/故事|剧情|讲什么|梗概|内容/.test(q)) return 'plot'
  if (/缺点|不好|烂|差|失望|吐槽|问题/.test(q)) return 'bad'
  if (/好看|推荐|喜欢|优点|精彩|值得/.test(q)) return 'good'
  if (/吵|分歧|争议|为什么|两极|撕/.test(q)) return 'why'
  return 'general'
}
function tokens(q) {
  const s = (q || '').toLowerCase().replace(/[，。？！、,.?!\s]/g, '')
  const out = []
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2))
  return out
}
function score(text, q) {
  const t = (text || '').toLowerCase()
  return tokens(q).reduce((n, g) => n + (t.includes(g) ? 1 : 0), 0)
}
function cjkRatio(text) {
  const t = (text || '').replace(/\s/g, '')
  if (!t) return 0
  let n = 0
  for (const ch of t) if (ch >= '一' && ch <= '鿿') n++
  return n / t.length
}
function rank(list, q, kind) {
  const prefer = (v) => {
    const r = Number(v.rating)
    if (kind === 'good') return r >= 7 ? 1 : 0
    if (kind === 'bad') return r > 0 && r <= 5 ? 1 : 0
    return 0
  }
  // 中文短评优先：界面全中文，引用原文也尽量给中文；没有中文才退回英文真实影评
  return [...list].sort((a, b) =>
    ((cjkRatio(b.text) > 0.3 ? 1 : 0) - (cjkRatio(a.text) > 0.3 ? 1 : 0))
    || (prefer(b) - prefer(a))
    || (score(b.text, q) - score(a.text, q))
    || ((b.word_count || 0) - (a.word_count || 0)),
  )
}
function clip(text, n = 110) {
  const clean = (text || '').replace(/\s+/g, ' ').trim()
  return clean.length <= n ? clean : `${clean.slice(0, n)}…`
}

/* ---------- 大模型流式对谈：真实影评做 grounding，回复逐字出现 ---------- */
async function sendLLM(q) {
  const roleName = character.value || ROLES.find((r) => r.key === role.value)?.name || '角色'
  messages.value.push({ from: 'user', text: q })
  messages.value.push({ from: 'role', text: '', quotes: [], roleName, mode: 'llm', streaming: true })
  // Vue3 响应式数组 push 的是代理，必须拿回代理引用再改，直接改原对象不会触发渲染
  const reply = messages.value[messages.value.length - 1]
  const history = messages.value.slice(0, -2).filter((m) => m.text)
    .map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text }))
    .slice(-12)

  abortCtl = new AbortController()
  let sourceList = []
  try {
    await api.characterChat(
      { movie_id: movieId.value, role: role.value, character: character.value, question: q, history },
      (ev) => {
        if (ev.type === 'sources') {
          sourceList = ev.items || []
        } else if (ev.type === 'delta') {
          reply.text += ev.text
          nextTick(scrollLog)
        } else if (ev.type === 'error') {
          reply.text = ev.message || '模型暂时没接上，请稍后再试。'
          reply.streaming = false
        }
      },
      abortCtl.signal,
    )
    // 模型按 #N 引用真实短评 → 把对应原文挂到引文区，做到每句可核对
    // 溯源双保险：模型写了 [N] 就按序号挂；没写序号就用最相关的真实短评兜底，
    // 保证每轮回答下面都能点到原文，不依赖模型的格式服从度。
    const cited = sourceList.filter((s) =>
      new RegExp(`\\[#?${s.index}\\]|#${s.index}(?!\\d)`).test(reply.text))
    let chosen = cited.length ? cited : [...sourceList].sort((a, b) => {
      const overlap = (s) => {
        const v = corpus.value.find((c) => String(c.review_id) === String(s.review_id))
        if (!v) return 0
        const t = (v.text || '').toLowerCase()
        return tokens(reply.text).reduce((n, g) => n + (t.includes(g) ? 1 : 0), 0)
      }
      return overlap(b) - overlap(a)
    })
    reply.quotes = chosen.slice(0, cited.length ? 3 : 1).map((s) => {
      const v = corpus.value.find((c) => String(c.review_id) === String(s.review_id))
      const label = s.source === 'douban' ? '豆瓣短评' : s.source === 'kaggle' ? 'Kaggle 影评' : 'TMDB 短评'
      return {
        text: v ? clip(v.text, 90) : `真实短评 #${s.index}`,
        rating: s.rating,
        source: cited.length ? label : `${label} · 本轮参考`,
        review_id: String(s.review_id || '').slice(0, 12),
      }
    })
  } catch (e) {
    // 后端临时不可用/未配置：本次回退到本地检索，不让用户看到报错死路
    messages.value.pop()
    messages.value.pop()
    chatMode.value = 'local'
    sendLocal(q)
    return
  } finally {
    reply.streaming = false
    abortCtl = null
    if (messages.value.length > 40) messages.value = messages.value.slice(-40)
    nextTick(scrollLog)
  }
}

function sendLocal(q) {
  const kind = classify(q)
  const picked = []

  if (kind === 'plot') {
    const ov = movie.value?.overview
    if (ov) picked.push({ text: clip(ov, 150), rating: null, source: '剧情简介 · TMDB', review_id: 'overview' })
  }

  const pool = rank(corpus.value, q, kind)
  const n = kind === 'why' ? 2 : 1
  for (const v of pool) {
    if (picked.length >= n) break
    if (picked.some((p) => p.review_id === v.review_id)) continue
    picked.push({ text: clip(v.text, kind === 'why' ? 90 : 130), rating: v.rating,
      source: v.source === 'douban' ? '豆瓣短评' : v.source === 'kaggle' ? 'Kaggle 影评' : 'TMDB 短评',
      review_id: String(v.review_id || '').slice(0, 12) })
  }

  // 角色口吻只做串场，不添加任何剧情/评价事实
  const intro = character.value
    ? (kind === 'why' ? '他们吵的点大概是这些：' : '关于这事，真实短评是这么说的：')
    : {
      viewer: kind === 'why' ? '我看了两遍，吵的点大概是这些：' : '我说说我的感觉：',
      critic: kind === 'why' ? '分歧集中在两处，原文比我有说服力：' : '摘一段当时的评价：',
      maker: kind === 'plot' ? '故事梗概是这样写的：' : '资料里观众是这么反馈的：',
    }[role.value]

  messages.value.push({ from: 'user', text: q })
  if (picked.length) {
    messages.value.push({ from: 'role', text: intro, quotes: picked,
      roleName: character.value || ROLES.find((r) => r.key === role.value)?.name })
  } else {
    messages.value.push({ from: 'role', text: '这部片我暂时没有可引用的真实句子。', roleName: '角色' })
  }
  if (messages.value.length > 40) messages.value = messages.value.slice(-40)
  nextTick(scrollLog)
}

function send(question) {
  const q = (question || '').trim()
  if (!q || sending.value) return
  if (!movieId.value || !character.value) return
  // 大模型需要真实语料做 grounding；没有语料时本地检索也不出东西，直接提示
  if (!corpus.value.length && !tried.value) return
  draft.value = ''
  if (chatMode.value === 'llm') {
    sending.value = true
    sendLLM(q).finally(() => { sending.value = false })
  } else {
    sendLocal(q)
  }
}
function scrollLog() {
  if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
}
</script>

<style scoped>
.chat { position: fixed; inset: 0; z-index: 200; }
.chat__scrim { position: absolute; inset: 0; background: rgba(35, 26, 16, 0.42); }
.chat__panel {
  position: absolute; right: 0; top: 0; bottom: 0;
  width: min(440px, 94vw);
  display: flex; flex-direction: column;
  background: #FBF6E9;
  border-left: 1px solid rgba(107, 78, 46, 0.4);
  box-shadow: -18px 0 50px rgba(35, 26, 16, 0.24);
  color: #33291C;
}
.chat__head {
  flex: 0 0 auto; display: flex; align-items: flex-start; justify-content: space-between;
  padding: 18px 20px 14px; background: #2E2419; color: #F5EAD4;
}
.chat__kicker { font-family: 'Orbitron', sans-serif; font-size: 8px; letter-spacing: 2px; color: #C9A87C; }
.chat__head h2 { margin: 6px 0 0; font-family: Georgia, 'Songti SC', serif; font-size: 20px; letter-spacing: 2px; }
.chat__head h2 em { display: block; font-size: 11px; font-style: italic; letter-spacing: 0; color: #D8AE86; margin-top: 2px; }
.chat__close {
  border: none; background: transparent; color: #F0B88A; cursor: pointer;
  font-size: 26px; line-height: 1; padding: 0 4px;
}
.chat__pick, .chat__roles { flex: 0 0 auto; padding: 12px 18px 0; }
.chat__label {
  display: block; font-family: 'Orbitron', sans-serif;
  font-size: 8.5px; letter-spacing: 2px; color: #9A8264; margin-bottom: 8px;
}
.chat__films { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: thin; }
.chat__film {
  flex: 0 0 62px; display: flex; flex-direction: column; align-items: center; gap: 4px;
  border: 1px solid transparent; background: transparent; cursor: pointer; padding: 3px 2px 5px;
  border-radius: 4px; transition: background 0.18s ease, border-color 0.18s ease;
}
.chat__film:hover, .chat__film.is-on { background: rgba(166, 48, 48, 0.07); border-color: rgba(166, 48, 48, 0.4); }
.chat__film-poster {
  width: 46px; height: 62px; border-radius: 2px;
  background: #E4D6BC center/cover no-repeat;
  border: 1px solid rgba(107, 78, 46, 0.3);
}
.chat__film b { width: 58px; font-size: 9.5px; font-weight: 500; color: #5B4A36; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat__film i { font-size: 8px; font-style: normal; color: #A63030; }
.chat__role-tabs { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; scrollbar-width: thin; }
.chat__role {
  flex: 0 0 auto; max-width: 150px;
  display: flex; flex-direction: column; gap: 3px; align-items: flex-start;
  padding: 8px 10px; border: 1px solid rgba(107, 78, 46, 0.3); border-radius: 3px;
  background: #FFFDF6; cursor: pointer; text-align: left;
  transition: border-color 0.18s ease, background 0.18s ease;
}
.chat__role:hover, .chat__role.is-on { border-color: #A63030; background: rgba(166, 48, 48, 0.06); }
.chat__role b { font-family: Georgia, 'Songti SC', serif; font-size: 13px; color: #2A1F14; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 128px; }
.chat__role span { font-size: 9px; color: #9A8264; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 128px; }
.chat__no-roles { margin: 2px 0 0; font-size: 11px; color: #9A8264; }
.chat__log {
  flex: 1 1 auto; min-height: 0; overflow-y: auto;
  padding: 14px 18px; display: flex; flex-direction: column; gap: 12px;
  background: repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 107, 71, 0.025) 31px 32px);
}
.chat__msg { max-width: 92%; display: flex; flex-direction: column; gap: 6px; }
.chat__msg--user { align-self: flex-end; align-items: flex-end; }
.chat__msg--role, .chat__msg--system { align-self: flex-start; }
.chat__bubble {
  margin: 0; padding: 9px 12px; border-radius: 10px; font-size: 12px; line-height: 1.65;
  background: #2E2419; color: #F5EAD4;
}
.chat__msg--role .chat__bubble { background: rgba(166, 48, 48, 0.1); color: #5B2B24; border-radius: 2px 10px 10px 10px; }
.chat__caret {
  display: inline-block; width: 2px; height: 1em; margin-left: 2px;
  vertical-align: -0.15em; background: #A63030;
  animation: chat-blink 0.9s steps(2, start) infinite;
}
@keyframes chat-blink { to { visibility: hidden; } }
.chat__mode {
  align-self: center; margin: 0; padding: 3px 10px;
  border: 1px solid rgba(166, 48, 48, 0.35); border-radius: 999px;
  font-size: 9px; letter-spacing: 1px; color: #A63030; background: rgba(166, 48, 48, 0.05);
}
.chat__msg--system p { margin: 0; font-size: 11px; line-height: 1.7; color: #8A7355; }
.chat__quotes { display: flex; flex-direction: column; gap: 6px; }
.chat__quote {
  margin: 0; padding: 8px 10px; border-left: 3px solid #A63030;
  background: #FFFDF6; font-size: 11.5px; line-height: 1.7; color: #5B4A36;
}
.chat__quote-star { color: #C2410C; font-family: Georgia, serif; font-weight: 700; margin-right: 4px; }
.chat__quote small { display: block; margin-top: 4px; font-size: 9px; color: #9A8264; }
.chat__source { font-size: 9px; letter-spacing: 0.5px; color: #9A8264; }
.chat__loading { margin: 0; font-size: 11px; color: #9A8264; }
.chat__compose { flex: 0 0 auto; padding: 12px 18px 16px; border-top: 1px solid rgba(107, 78, 46, 0.25); background: #F3EAD6; }
.chat__quick { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.chat__quick button {
  padding: 4px 9px; border: 1px solid rgba(107, 78, 46, 0.3); border-radius: 999px;
  background: #FFFDF6; color: #6B5A43; font-size: 10px; cursor: pointer;
}
.chat__quick button:hover { border-color: #A63030; color: #A63030; }
.chat__form { display: flex; gap: 8px; }
.chat__form input {
  flex: 1 1 auto; min-width: 0; padding: 9px 11px;
  border: 1px solid rgba(107, 78, 46, 0.3); border-radius: 3px;
  background: #FFFDF6; color: #33291C; font-size: 12px;
}
.chat__form button {
  flex: 0 0 auto; padding: 0 16px; border: none; border-radius: 999px;
  background: #8B4513; color: #FBF6E9; font-size: 11px; cursor: pointer;
}
.chat__form button:disabled { opacity: 0.4; cursor: not-allowed; }
.chat__note { margin: 7px 0 0; font-size: 9px; color: #9A8264; }
.chat-fade-enter-active, .chat-fade-leave-active { transition: opacity 0.22s ease; }
.chat-fade-enter-active .chat__panel, .chat-fade-leave-active .chat__panel { transition: transform 0.28s cubic-bezier(0.22, 0.7, 0.3, 1); }
.chat-fade-enter-from, .chat-fade-leave-to { opacity: 0; }
.chat-fade-enter-from .chat__panel, .chat-fade-leave-to .chat__panel { transform: translateX(100%); }
@media (max-width: 640px) {
  .chat__panel { width: 100vw; }
}
</style>
