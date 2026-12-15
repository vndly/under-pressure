<!-- Each screen is a route of src/router.ts; until the player gives a name, the name screen stands in for all of them -->
<script setup lang="ts">
import {onBeforeUnmount, onMounted, provide} from 'vue'
import {useRoute} from 'vue-router'
import {SoundBoard} from '@/audio/sound_board'
import {SOUND_BOARD} from '@/audio/sound_board_key'
import NameScreen from '@/components/screens/name_screen.vue'
import {spokenLanguage} from '@/settings/chosen_language'
import {playerName} from '@/settings/player_name'

const route = useRoute()
const sound = new SoundBoard()
provide(SOUND_BOARD, sound) // one board for every screen: the buttons' press, the lobby's signals and the mission's sounds

/**
 * Lets sound start on the first click, tap or key press, as browsers require a gesture: a mouse counts on press, a
 * finger only on release.
 */
function onGesture(): void {
  sound.unlock()
}

/**
 * Plays a button going down for every button or link pressed, by click, tap or key, but those inside a part that plays
 * its own sounds: the mission's room strip and room, whose controls have their own feel.
 * @param event The click.
 */
function onClick(event: MouseEvent): void {
  const target = event.target
  if (!(target instanceof Element)) {
    return
  }
  const pressed = target.closest('button, a[href]')
  if (pressed === null || (pressed instanceof HTMLButtonElement && pressed.disabled) || pressed.closest('[data-own-sounds]') !== null) {
    return
  }
  sound.press()
}

onMounted(() => {
  window.addEventListener('pointerdown', onGesture)
  window.addEventListener('pointerup', onGesture)
  window.addEventListener('keydown', onGesture)
  // Caught on the way down, so a button whose handler stops the click still sounds
  window.addEventListener('click', onClick, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGesture)
  window.removeEventListener('pointerup', onGesture)
  window.removeEventListener('keydown', onGesture)
  window.removeEventListener('click', onClick, true)
  sound.close()
})
</script>

<template>
  <NameScreen v-if="playerName === null" />
  <!-- Keyed by the address, so another crew's or map's address gets a fresh screen rather than the router reusing this one, and by the language, so a language chosen in the settings builds it again in that language -->
  <RouterView v-else :key="`${spokenLanguage}:${route.fullPath}`" />
</template>
