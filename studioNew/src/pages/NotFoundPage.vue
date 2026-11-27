<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="not-found">
    <h1>404</h1>
    <p>这个页面不存在，或者对应的功能未启用。</p>
    <RouterLink to="/">返回首页</RouterLink>
  </section>
</template>

<style scoped>
.not-found {
  display: grid;
  place-content: center;
  gap: 0.5rem;
  min-height: 50vh;
  text-align: center;
  color: var(--text, #f4f6fb);
}

.not-found a {
  color: var(--accent, #6ea8fe);
}
</style>
