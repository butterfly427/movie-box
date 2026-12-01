<template>
  <!--
    海报扇：斜向叠放的真实海报（扉页主视觉）。
    参考旧杂志封面的 cover-visual 拼贴，悬停时展开。
  -->
  <div v-if="items.length" class="fan">
    <figure
      v-for="(m, i) in items"
      :key="m.key"
      class="fan__card"
      :style="{
        backgroundImage: m.poster ? `url(${m.poster})` : 'none',
        zIndex: items.length - i,
        '--rot': `${(i - (items.length - 1) / 2) * 7}deg`,
        '--x': `${(i - (items.length - 1) / 2) * 46}px`,
      }"
    >
      <figcaption>{{ m.caption }}</figcaption>
    </figure>
  </div>
</template>

<script setup>
defineProps({
  items: { type: Array, default: () => [] }, // [{ key, poster, caption }]
})
</script>

<style scoped>
.fan {
  position: relative;
  height: 218px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.fan__card {
  position: absolute;
  width: 128px;
  height: 186px;
  margin: 0;
  background: #3B2E20 center/cover no-repeat;
  border: 5px solid #FFFDF6;
  border-bottom-width: 22px;
  box-shadow: 0 10px 26px rgba(40, 28, 16, 0.45);
  transform: rotate(var(--rot)) translateX(var(--x));
  transform-origin: 50% 120%;
  filter: sepia(0.25) saturate(0.95);
  transition: transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), filter 0.3s ease;
}
.fan__card figcaption {
  position: absolute;
  left: 0;
  right: 0;
  bottom: -20px;
  font-size: 8.5px;
  color: #6B5A43;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  letter-spacing: 0.5px;
}
.fan:hover .fan__card {
  transform: rotate(calc(var(--rot) * 0.35)) translateX(calc(var(--x) * 1.35)) translateY(-6px);
  filter: sepia(0.08) saturate(1.05);
}
</style>
