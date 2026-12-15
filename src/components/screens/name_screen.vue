<!-- Shown before any other screen until the player gives a name; nothing goes on without one -->
<script setup lang="ts">
import NameForm from '@/components/settings/name_form.vue'
import {translate} from '@/language/translate'
import {savePlayerName} from '@/settings/player_name'
</script>

<template>
  <div class="name-screen photo-screen">
    <main class="name-screen-main photo-screen-main">
      <h1 class="screen-title">Under Pressure</h1>
      <NameForm class="name-screen-form" :label="translate('name.question')" :submit-label="translate('name.continue')" @save="savePlayerName" />
    </main>
  </div>
</template>

<style scoped>
/* Over the home screen's photograph of the control room */
.name-screen-main {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 2.5rem;
  padding: 1rem;
}

.name-screen-form {
  --name-form-align: center;
  width: min(22rem, 100%);
}
</style>
