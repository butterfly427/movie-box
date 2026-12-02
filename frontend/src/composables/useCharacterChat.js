// ============================================================
// 角色陪伴抽屉 · 全局单例
//
// 为什么提到组件之外：电影详情页、顶部导航、影评年鉴三处都能唤起，
// 各自维护一份状态会导致「从详情页开的是 Sing、从导航开的是另一部片」
// 这种串台。和 useBlindBox 同一个模式：状态在模块顶层，组件只读它。
//
// 两种进入方式：
//   open(movieId) —— 从电影详情页进来，锁定这部片，直接挑角色
//   open()        —— 从导航进来，先看全库角色墙，跨片挑
// ============================================================
import { ref } from 'vue'

const visible = ref(false)
const seedMovieId = ref(null)
const seedCharacter = ref(null)
// 从详情页进来锁定当前片；从导航进来可以自由换片
const locked = ref(false)

export const characterChat = {
  visible,
  seedMovieId,
  seedCharacter,
  locked,
  open(nextMovieId = null, nextCharacter = null) {
    seedMovieId.value = nextMovieId || null
    seedCharacter.value = nextCharacter || null
    locked.value = !!nextMovieId
    visible.value = true
  },
  close() {
    visible.value = false
  },
}
