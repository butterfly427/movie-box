<script setup>
// ============================================================
// 角色陪伴抽屉 · 全站唯一实例（挂在 App.vue 根上）
//
// 定位：不是数据核对工具，是「和电影里的人坐下来聊会儿」。
// 入口三处共用同一个抽屉：电影详情页（锁定当前片）、顶部导航（角色墙）、
// 影评年鉴报头（跟着书里选中的片）。
//
// 两条硬约束：
//  1. 角色名/演员名来自 TMDB 真实演职员表，不编造、不翻译。
//  2. 不展示任何技术溯源文案 —— 那会把「像真人」的沉浸感打碎。
//     事实边界放在后端提示词和确定性兜底里，前端只管好好说话。
// ============================================================
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { api } from '../../api'
import { characterChat } from '../../composables/useCharacterChat'

const QUICK = ['我今天有点累', '陪我待会儿', '有点想不通', '你呢？']

const gallery = ref([])
const movieId = ref(null)
const movieTitle = ref('')
// 影片海报与官方宣传语来自 /roles 真实字段，做对话场景头
const moviePoster = ref('')
const movieTagline = ref('')
const roles = ref([])
const character = ref(null)
const messages = ref([])
const draft = ref('')
const loading = ref(false)
const tried = ref(false)
const sending = ref(false)
const logEl = ref(null)
let abortCtl = null

const locked = characterChat.locked
const canChat = computed(() => !!movieId.value && !!character.value)
// 当前角色的真实演员照片（TMDB profile_path，走本地图片代理）
const currentCard = computed(() => roles.value.find((r) => r.data.name === character.value))
const currentAvatar = computed(() => currentCard.value?.data?.profile_url || '')

function close() { characterChat.close() }

function scrollLog() {
  if (logEl.value) logEl.value.scrollTop = logEl.value.scrollHeight
}

function abort() {
  if (abortCtl) { abortCtl.abort(); abortCtl = null }
  sending.value = false
}

/* ---------- 角色墙：跨片挑真实片中人物 ---------- */
async function loadGallery() {
  gallery.value = []
  loading.value = true
  try {
    const res = await api.characterGallery(60)
    gallery.value = res?.items || []
  } catch {
    gallery.value = []
  } finally {
    loading.value = false
  }
}

/* ---------- 一部片的真实角色卡（最多 24 个） ---------- */
async function loadRoles(id) {
  abort()
  movieId.value = id
  roles.value = []
  movieTitle.value = ''
  tried.value = false
  loading.value = true
  try {
    const res = await api.characterRoles(id)
    roles.value = res?.roles || []
    movieTitle.value = res?.title || ''
    moviePoster.value = res?.poster_url || ''
    movieTagline.value = res?.tagline || ''
    if (!character.value || !roles.value.some((r) => r.data.name === character.value)) {
      character.value = roles.value[0]?.data.name || null
    }
  } catch {
    roles.value = []
  } finally {
    tried.value = true
    loading.value = false
  }
}

function backToGallery() {
  abort()
  movieId.value = null
  character.value = null
  messages.value = []
  loadGallery()
}

/* ---------- 换角色 = 换一个人说话，记忆按角色隔离 ---------- */
watch(character, (name) => {
  messages.value = []
  abort()
  if (!name) return
  const card = roles.value.find((r) => r.data.name === name)
  messages.value.push({
    from: 'role',
    text: card?.data?.first_mes || `我是 ${name}。你来了，今天过得怎么样？`,
  })
  nextTick(scrollLog)
})

/* ---------- 打开时：详情页带片进来，导航进来看角色墙 ----------
   ⚠️ watch 必须读 .value：getter 返回 ref 对象本身时引用恒定，
   visible 从 false→true 也不会触发（踩过一次：角色列表全空）。 */
watch(() => characterChat.visible.value, async (on) => {
  if (!on) { abort(); return }
  messages.value = []
  character.value = characterChat.seedCharacter.value
  const seed = characterChat.seedMovieId.value
  if (seed) {
    await loadRoles(seed)
  } else {
    movieId.value = null
    movieTitle.value = ''
    roles.value = []
    await loadGallery()
  }
  nextTick(scrollLog)
}, { immediate: true })

/* ---------- 流式对话：逐字出现，和真人打字一样 ---------- */
async function send(question) {
  const q = (question || draft.value).trim()
  if (!q || sending.value || !canChat.value) return
  draft.value = ''
  messages.value.push({ from: 'user', text: q })
  messages.value.push({ from: 'role', text: '', streaming: true })
  // Vue3 的响应式数组 push 存的是代理，必须拿回代理引用再改，否则 DOM 不动
  const reply = messages.value[messages.value.length - 1]
  const history = messages.value
    .slice(0, -2)
    .filter((m) => m.from !== 'system' && m.text)
    .map((m) => ({ role: m.from === 'user' ? 'user' : 'assistant', content: m.text }))
    .slice(-24)

  sending.value = true
  abortCtl = new AbortController()
  try {
    await api.characterChat(
      { movie_id: movieId.value, role: 'incharacter', character: character.value,
        question: q, history },
      (ev) => {
        if (ev.type === 'delta') {
          reply.text += ev.text
          nextTick(scrollLog)
        } else if (ev.type === 'error') {
          reply.text = ev.message || 'TA 好像走神了，等会儿再叫 TA 吧。'
        }
      },
      abortCtl.signal,
    )
  } catch {
    reply.text = 'TA 好像走神了，等会儿再叫 TA 吧。'
  } finally {
    reply.streaming = false
    abortCtl = null
    sending.value = false
    // 有界历史：只留最近 40 条气泡，长时间陪聊也不吃内存
    if (messages.value.length > 40) messages.value = messages.value.slice(-40)
    nextTick(scrollLog)
  }
}

function onKey(e) {
  if (!characterChat.visible.value || e.key !== 'Escape') return
  e.preventDefault()
  document.activeElement?.blur?.()
  close()
}
watch(() => characterChat.visible.value, (v) => {
  if (v) document.addEventListener('keydown', onKey)
  else document.removeEventListener('keydown', onKey)
}, { immediate: true })
onBeforeUnmount(() => {
  abort()
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="cc-fade">
      <div v-if="characterChat.visible.value" class="cc" role="dialog" aria-modal="true" aria-label="角色陪伴">
        <div class="cc__scrim" @click="close" />
        <section class="cc__panel">
          <header class="cc__head">
            <div class="cc__head-text">
              <span class="cc__kicker">MOVIE BOX · COMPANION</span>
              <h2>和角色聊聊 <em>Stay a while</em></h2>
            </div>
            <button type="button" class="cc__close" aria-label="关闭" @click="close">×</button>
          </header>

          <!-- 第一层：角色墙（导航入口） -->
          <div v-if="!movieId" class="cc__gallery">
            <p class="cc__intro">挑一个人，坐下来聊会儿。</p>
            <div v-if="gallery.length" class="cc__films">
              <article v-for="g in gallery" :key="g.movie_id" class="cc__film">
                <button type="button" class="cc__film-main" @click="loadRoles(g.movie_id)">
                  <span class="cc__poster">
                    <img v-if="g.poster_url" :src="g.poster_url" :alt="g.title" />
                    <i v-else>🎬</i>
                  </span>
                  <span class="cc__film-meta">
                    <b>{{ g.title }}</b>
                    <small>{{ g.year || '—' }} · {{ g.rating != null ? g.rating.toFixed(1) : '—' }} 分</small>
                  </span>
                </button>
                <div class="cc__chips">
                  <button
                    v-for="r in g.roles"
                    :key="r.character"
                    type="button"
                    @click="loadRoles(g.movie_id); character = r.character"
                  >
                    <img v-if="r.profile_url" :src="r.profile_url" :alt="r.character" />
                    <span>{{ r.character }}<small>{{ r.actor }} 饰</small></span>
                  </button>
                </div>
              </article>
            </div>
            <p v-else class="cc__hint">正在翻演职员表…</p>
          </div>

          <!-- 第二层：挑片中人物 + 对话 -->
          <template v-else>
            <!-- 影片场景头：海报 + 当前角色真人照片 + 官方宣传语（全部真实字段） -->
            <div class="cc__scene">
              <div v-if="moviePoster" class="cc__scene-bg" :style="{ backgroundImage: `url(${moviePoster})` }" />
              <img v-if="moviePoster" class="cc__scene-poster" :src="moviePoster" :alt="movieTitle" />
              <div class="cc__scene-info">
                <span class="cc__scene-kicker">现在和你说话的人</span>
                <div class="cc__scene-person">
                  <img v-if="currentAvatar" class="cc__scene-avatar" :src="currentAvatar" :alt="character" />
                  <i v-else class="cc__scene-avatar cc__scene-avatar--empty">🎬</i>
                  <div class="cc__scene-name">
                    <h3>{{ character || '挑一位片中人物' }}</h3>
                    <p v-if="currentCard">{{ currentCard.data.extensions.actor }} 饰 · 《{{ movieTitle }}》</p>
                    <p v-else>《{{ movieTitle }}》</p>
                  </div>
                </div>
                <p v-if="movieTagline" class="cc__scene-tagline">{{ movieTagline }}</p>
              </div>
            </div>

            <div class="cc__crumb">
              <button v-if="!locked" type="button" @click="backToGallery">← 换个角色</button>
              <span>《{{ movieTitle }}》</span>
              <small>{{ roles.length }} 位片中人物</small>
            </div>

            <div v-if="roles.length" class="cc__roles">
              <button
                v-for="r in roles"
                :key="r.data.name"
                type="button"
                class="cc__role"
                :class="{ 'is-on': character === r.data.name }"
                :title="`${r.data.name} · ${r.data.extensions.actor} 饰`"
                @click="character = r.data.name"
              >
                <img v-if="r.data.profile_url" :src="r.data.profile_url" :alt="r.data.name" />
                <i v-else class="cc__role-photo--empty">🎬</i>
                <b>{{ r.data.name }}</b><small>{{ r.data.extensions.actor }} 饰</small>
              </button>
            </div>
            <p v-else-if="tried && !loading" class="cc__hint">这部片没有可用的角色，换一部试试。</p>
            <p v-else class="cc__hint">正在翻演职员表…</p>

            <div ref="logEl" class="cc__log">
              <div class="cc__msg cc__msg--note">
                <p v-if="character">你正在和「{{ character }}」聊天。放松点，想说什么都行。</p>
                <p v-else>选一位片中人物，TA 会陪你聊。</p>
              </div>
              <div v-for="(m, i) in messages" :key="i" class="cc__msg" :class="`cc__msg--${m.from}`">
                <img v-if="m.from === 'role' && currentAvatar" class="cc__msg-avatar" :src="currentAvatar" :alt="character" />
                <p class="cc__bubble">
                  {{ m.text }}<span v-if="m.streaming" class="cc__caret" aria-hidden="true" />
                </p>
              </div>
              <p v-if="sending && !messages.at(-1)?.text" class="cc__hint">TA 正在想怎么回你…</p>
            </div>

            <div class="cc__compose">
              <div class="cc__quick">
                <button v-for="q in QUICK" :key="q" type="button" @click="send(q)">{{ q }}</button>
              </div>
              <form class="cc__form" @submit.prevent="send(draft)">
                <input
                  v-model="draft"
                  type="text"
                  maxlength="200"
                  :placeholder="character ? `和 ${character} 说说话…` : '先选一位片中人物'"
                  :disabled="!canChat"
                  aria-label="输入想说的话"
                />
                <button type="submit" :disabled="!canChat || !draft.trim() || sending">发送</button>
              </form>
              <p class="cc__note">角色陪伴只为让你松口气，不能替代真实的人和专业帮助。</p>
            </div>
          </template>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.cc { position: fixed; inset: 0; z-index: 200; }
.cc__scrim { position: absolute; inset: 0; background: rgba(42, 31, 20, 0.38); }
.cc__panel {
  position: absolute; right: 0; top: 0; bottom: 0;
  width: min(470px, 96vw);
  display: flex; flex-direction: column;
  background: linear-gradient(160deg, #FDF8ED 0%, #F5EBD8 100%);
  border-left: 1px solid rgba(107, 78, 46, 0.35);
  box-shadow: -20px 0 60px rgba(42, 31, 20, 0.22);
  color: #3E3021;
}
.cc__head {
  flex: 0 0 auto; display: flex; align-items: flex-start; justify-content: space-between;
  padding: 18px 20px 15px;
  background: linear-gradient(135deg, #5C4632, #3E3021);
  color: #F7EDDA;
}
.cc__kicker { font-family: 'Orbitron', sans-serif; font-size: 8px; letter-spacing: 2px; color: #D5B68B; }
.cc__head h2 { margin: 5px 0 0; font-family: Georgia, 'Songti SC', serif; font-size: 20px; letter-spacing: 2px; }
.cc__head h2 em { display: block; margin-top: 2px; font-size: 11px; font-style: italic; letter-spacing: 0; color: #DBB891; }
.cc__close {
  border: 0; background: transparent; color: #F0C6A0; cursor: pointer;
  font-size: 28px; line-height: 1; padding: 0 4px;
}
.cc__close:hover { color: #fff; }

/* 角色墙 */
.cc__gallery { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 18px; }
.cc__intro { margin: 0 0 14px; font-family: Georgia, 'Songti SC', serif; font-size: 16px; color: #6B5337; }
.cc__films { display: flex; flex-direction: column; gap: 12px; }
.cc__film {
  padding: 10px; border: 1px solid rgba(107, 78, 46, 0.22); border-radius: 6px;
  background: rgba(255, 253, 246, 0.8);
}
.cc__film-main { display: flex; align-items: center; gap: 11px; width: 100%; border: 0; background: transparent; cursor: pointer; padding: 0; text-align: left; }
.cc__poster {
  flex: 0 0 44px; height: 62px; border-radius: 3px; overflow: hidden;
  background: #E8D9BE; border: 1px solid rgba(107, 78, 46, 0.3);
  display: flex; align-items: center; justify-content: center;
}
.cc__poster img { width: 100%; height: 100%; object-fit: cover; }
.cc__poster i { font-size: 18px; font-style: normal; }
.cc__film-meta { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.cc__film-meta b { font-family: Georgia, 'Songti SC', serif; font-size: 14px; color: #33291C; }
.cc__film-meta small, .cc__chips small { font-size: 9px; color: #9A8264; }
.cc__chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 8px; }
.cc__chips button {
  display: flex; flex-direction: row; align-items: center; gap: 6px;
  padding: 3px 9px 3px 3px; border: 1px solid rgba(107, 78, 46, 0.28); border-radius: 999px;
  background: #FFFDF6; color: #6B5337; font-size: 10px; cursor: pointer;
}
.cc__chips button img {
  flex: 0 0 26px; width: 26px; height: 26px; border-radius: 50%; object-fit: cover;
  background: #E8D9BE;
}
.cc__chips button span { display: flex; flex-direction: column; align-items: flex-start; gap: 1px; }
.cc__chips button:hover { border-color: #A0522D; color: #A0522D; }

/* 影片场景头：海报作背景 + 前景海报 + 角色真人照片 */
.cc__scene {
  position: relative; flex: 0 0 auto; height: 146px; overflow: hidden;
  background: #2E2418; border-bottom: 1px solid rgba(107, 78, 46, 0.35);
}
.cc__scene-bg {
  position: absolute; inset: -22px; background-size: cover; background-position: center 22%;
  filter: blur(14px) brightness(.42) saturate(.9); transform: scale(1.08);
}
.cc__scene::after {
  content: ''; position: absolute; inset: 0; pointer-events: none;
  background: linear-gradient(90deg, rgba(31, 24, 16, .88) 0%, rgba(31, 24, 16, .44) 62%, rgba(31, 24, 16, .12) 100%);
}
.cc__scene-poster {
  position: absolute; right: 16px; top: 13px; width: 82px; height: 120px; object-fit: cover;
  border: 2px solid rgba(255, 246, 230, .82); border-radius: 3px;
  box-shadow: 0 10px 24px rgba(0, 0, 0, .42); transform: rotate(1.5deg);
}
.cc__scene-info { position: relative; z-index: 2; padding: 16px 18px; max-width: calc(100% - 116px); color: #FFF6E4; }
.cc__scene-kicker { font-family: 'Orbitron', sans-serif; font-size: 8px; letter-spacing: 2px; color: #E8C79A; }
.cc__scene-person { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.cc__scene-avatar {
  flex: 0 0 52px; width: 52px; height: 52px; border-radius: 50%; object-fit: cover;
  border: 2px solid #D9B67E; box-shadow: 0 2px 12px rgba(0, 0, 0, .35); background: #E8D9BE;
}
.cc__scene-avatar--empty { display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 20px; }
.cc__scene-name { min-width: 0; }
.cc__scene-name h3 {
  margin: 0; font-family: Georgia, 'Songti SC', serif; font-size: 19px; letter-spacing: 1px;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.cc__scene-name p { margin: 3px 0 0; font-size: 10px; color: #DCC3A0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cc__scene-tagline {
  margin: 10px 0 0; font-family: Georgia, 'Songti SC', serif; font-size: 11px; font-style: italic;
  line-height: 1.5; color: #EAD7B8; opacity: .9;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}

/* 角色条 + 对话 */
.cc__crumb {
  flex: 0 0 auto; display: flex; align-items: center; gap: 10px;
  padding: 12px 18px 8px; font-size: 12px; color: #7A6246;
}
.cc__crumb button { border: 0; background: transparent; color: #A0522D; cursor: pointer; font-size: 11px; padding: 0; }
.cc__crumb small { margin-left: auto; font-size: 9px; color: #A79377; }
.cc__roles {
  flex: 0 0 auto; display: flex; gap: 7px; overflow-x: auto;
  padding: 2px 18px 10px; scrollbar-width: thin;
}
.cc__role {
  flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 3px;
  width: 74px; padding: 8px 5px; border: 1px solid rgba(107, 78, 46, 0.28); border-radius: 10px;
  background: #FFFDF6; cursor: pointer; transition: border-color .18s, background .18s, transform .18s;
}
.cc__role img {
  width: 42px; height: 42px; border-radius: 50%; object-fit: cover;
  background: #E8D9BE; border: 1px solid rgba(107, 78, 46, .2);
}
.cc__role-photo--empty {
  width: 42px; height: 42px; border-radius: 50%; background: #E8D9BE;
  display: flex; align-items: center; justify-content: center; font-style: normal; font-size: 17px;
}
.cc__role:hover, .cc__role.is-on {
  border-color: #A0522D; background: rgba(160, 82, 45, 0.08); transform: translateY(-2px);
}
.cc__role.is-on { box-shadow: 0 3px 10px rgba(160, 82, 45, .16); }
.cc__role b {
  font-family: Georgia, 'Songti SC', serif; font-size: 11px; color: #3E3021;
  white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; text-align: center;
}
.cc__role small { font-size: 8px; color: #9A8264; white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis; text-align: center; }
.cc__hint { margin: 6px 18px 10px; font-size: 11px; color: #9A8264; }
.cc__log {
  flex: 1 1 auto; min-height: 0; overflow-y: auto;
  padding: 14px 18px; display: flex; flex-direction: column; gap: 11px;
  background: repeating-linear-gradient(0deg, transparent 0 31px, rgba(139, 115, 85, 0.025) 31px 32px);
}
.cc__msg { max-width: 92%; display: flex; align-items: flex-start; gap: 7px; }
.cc__msg-avatar {
  flex: 0 0 28px; width: 28px; height: 28px; border-radius: 50%; object-fit: cover;
  border: 1px solid rgba(107, 78, 46, .28); background: #E8D9BE; margin-top: 2px;
}
.cc__msg--user { align-self: flex-end; }
.cc__msg--role, .cc__msg--note { align-self: flex-start; }
.cc__bubble {
  margin: 0; padding: 10px 13px; border-radius: 14px; line-height: 1.75;
  font-size: 12.5px; white-space: pre-wrap;
}
.cc__msg--user .cc__bubble { background: #8B7355; color: #FFF8EA; border-bottom-right-radius: 3px; }
.cc__msg--role .cc__bubble {
  background: #FFFDF6; color: #4A3827; border: 1px solid rgba(107, 78, 46, 0.18);
  border-bottom-left-radius: 3px; box-shadow: 0 2px 8px rgba(90, 68, 44, 0.06);
}
.cc__msg--note p { margin: 0; font-size: 10.5px; line-height: 1.7; color: #9A8264; }
.cc__caret {
  display: inline-block; width: 2px; height: 1em; margin-left: 2px;
  vertical-align: -0.15em; background: #A0522D; animation: cc-blink .9s steps(2, start) infinite;
}
@keyframes cc-blink { to { visibility: hidden; } }

.cc__compose { flex: 0 0 auto; padding: 12px 18px 14px; border-top: 1px solid rgba(107, 78, 46, 0.2); background: rgba(243, 234, 214, 0.85); }
.cc__quick { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.cc__quick button {
  padding: 5px 10px; border: 1px solid rgba(107, 78, 46, 0.28); border-radius: 999px;
  background: #FFFDF6; color: #7A6246; font-size: 10px; cursor: pointer;
}
.cc__quick button:hover { border-color: #A0522D; color: #A0522D; }
.cc__form { display: flex; gap: 8px; }
.cc__form input {
  flex: 1 1 auto; min-width: 0; padding: 10px 12px;
  border: 1px solid rgba(107, 78, 46, 0.28); border-radius: 999px;
  background: #FFFDF6; color: #3E3021; font-size: 12px; outline: none;
}
.cc__form input:focus { border-color: #A0522D; }
.cc__form button {
  flex: 0 0 auto; padding: 0 18px; border: 0; border-radius: 999px;
  background: linear-gradient(135deg, #8B4513, #A0522D); color: #FFF8EA;
  font-size: 11px; cursor: pointer;
}
.cc__form button:disabled { opacity: .4; cursor: not-allowed; }
.cc__note { margin: 7px 0 0; font-size: 9px; line-height: 1.5; color: #A79377; }

.cc-fade-enter-active, .cc-fade-leave-active { transition: opacity .22s ease; }
.cc-fade-enter-active .cc__panel, .cc-fade-leave-active .cc__panel { transition: transform .3s cubic-bezier(.22,.7,.3,1); }
.cc-fade-enter-from, .cc-fade-leave-to { opacity: 0; }
.cc-fade-enter-from .cc__panel, .cc-fade-leave-to .cc__panel { transform: translateX(100%); }
@media (max-width: 640px) { .cc__panel { width: 100vw; } }
</style>
