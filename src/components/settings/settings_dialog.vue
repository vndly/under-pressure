<!-- The settings, opened from the home screen: for now only the player's name -->
<script setup lang="ts">
import {onBeforeUnmount, onMounted} from 'vue'
import {vWorn} from '@/components/rooms/part_paint'
import NameForm from '@/components/settings/name_form.vue'
import {translate} from '@/language/translate'
import {playerName, savePlayerName} from '@/settings/player_name'

const emit = defineEmits<{
  close: [] // the player is done: the name was saved, or they cancelled
}>()

/**
 * Keeps the new name, then closes.
 * @param name The name to keep.
 */
function save(name: string): void {
  savePlayerName(name)
  emit('close')
}

/**
 * Closes without saving on Escape, wherever the keyboard is: a click on the dialog's background takes it out of
 * the dialog, onto the page.
 * @param event The key press.
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') {
    emit('close')
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="settings-title">
    <div v-worn="'settings'" class="dialog-card settings-card">
      <h2 id="settings-title" class="dialog-title">{{ translate('settings.title') }}</h2>
      <NameForm :label="translate('settings.yourName')" :submit-label="translate('settings.saveName')" :initial-name="playerName ?? ''" @save="save">
        <button type="button" class="push-button is-quiet" @click="emit('close')">{{ translate('settings.cancel') }}</button>
      </NameForm>
    </div>
  </div>
</template>

<style scoped>
.settings-card {
  width: min(26rem, 100%);
}
</style>
