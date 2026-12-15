<!-- The settings, opened from the home screen: the language the game speaks and the player's name -->
<script setup lang="ts">
import {onBeforeUnmount, onMounted} from 'vue'
import {vWorn} from '@/components/rooms/part_paint'
import NameForm from '@/components/settings/name_form.vue'
import {LANGUAGES, type Language} from '@/language/language'
import {translate} from '@/language/translate'
import {chooseLanguage, spokenLanguage} from '@/settings/chosen_language'
import {playerName, savePlayerName} from '@/settings/player_name'

const emit = defineEmits<{
  close: [] // the player is done: a language was chosen, the name was saved, or they cancelled
}>()

/**
 * Speaks the language chosen, then closes: the screen behind is built again in it.
 * @param language The language chosen.
 */
function choose(language: Language): void {
  chooseLanguage(language)
  emit('close')
}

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
      <div class="settings-language" role="group" aria-labelledby="settings-language-label">
        <span id="settings-language-label" class="settings-label">{{ translate('settings.language') }}</span>
        <div class="settings-language-keys">
          <!-- Each language named in its own words, so a player who can't read the one spoken still finds theirs -->
          <button
            v-for="language in LANGUAGES"
            :key="language"
            v-worn
            type="button"
            class="bakelite-key settings-language-key"
            :lang="language"
            :aria-pressed="language === spokenLanguage"
            @click="choose(language)"
          >
            {{ translate(`language.${language}`) }}
          </button>
        </div>
      </div>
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

.settings-language {
  display: grid;
  gap: 0.75rem;
}

/* Lettered like the name field's label below it */
.settings-label {
  font-family: var(--font-label);
  font-size: 1.125rem;
  letter-spacing: 0.02em;
}

/* The three keys on one row down to a 360 px phone's card */
.settings-language-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.settings-language-key {
  padding: 0 0.75rem;
  font-size: 1rem;
}
</style>
