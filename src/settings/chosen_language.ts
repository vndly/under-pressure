/**
 * The language the player chose in the settings, kept in the browser so later visits speak it. Until they choose one,
 * the game speaks the browser's; on the dev server, `?lang=` in the address still forces one over both.
 */
import {readonly, ref} from 'vue'
import {activeLanguage, browserLanguage, forcedLanguage, isLanguage, setLanguage, type Language} from '@/language/language'

const STORAGE_KEY = 'underpressure.language' // where the browser keeps the choice

const spoken = ref<Language>(activeLanguage()) // the language the game speaks, which the app builds its screen in
let justChosen = false // whether the player chose a language since a screen last asked, so it can hand the keyboard back

/** The language the game speaks; changed only through loadChosenLanguage and chooseLanguage */
export const spokenLanguage = readonly(spoken)

/**
 * Speaks the language the browser kept, as the page does when it opens: the one the dev server's address forces,
 * else the player's choice, else the browser's own. A language the game no longer speaks counts as no choice, and so
 * does a browser that won't let the page read its storage.
 */
export function loadChosenLanguage(): void {
  let stored: string | null
  try {
    stored = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    stored = null
  }
  setLanguage(forcedLanguage() ?? (isLanguage(stored) ? stored : browserLanguage()))
  spoken.value = activeLanguage()
}

/**
 * Speaks a language the player chose, and keeps the choice for this visit and later ones.
 * @param language The language chosen.
 */
export function chooseLanguage(language: Language): void {
  justChosen = language !== spoken.value
  setLanguage(language)
  spoken.value = language
  try {
    window.localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // The browser won't store it (storage full or blocked): the choice lasts until the page is closed
  }
}

/** Whether the player chose another language since this was last asked; asking forgets it */
export function takeLanguageChosen(): boolean {
  const chosen = justChosen
  justChosen = false
  return chosen
}

loadChosenLanguage()
