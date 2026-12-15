/**
 * The language the game speaks: English, Spanish or French, picked from the browser's preferred languages as the page
 * opens, until the player chooses one in the settings (`src/settings/chosen_language.ts`). On the dev server only,
 * `?lang=es` or `?lang=fr` in the address forces one over both.
 */

/** A language the game is written in */
export type Language = 'en' | 'es' | 'fr'

/** Every language the game is written in, English first as the fallback */
export const LANGUAGES: readonly Language[] = [
  'en',
  'es',
  'fr',
]

/** The language spoken when the browser prefers none of the game's */
export const DEFAULT_LANGUAGE: Language = 'en'

let current: Language = DEFAULT_LANGUAGE // the language the game speaks

/**
 * Tells whether a value names one of the game's languages.
 * @param value The value to check.
 */
export function isLanguage(value: unknown): value is Language {
  return LANGUAGES.some((language) => language === value)
}

/**
 * The game's language for a browser's preferred languages: the first of them, in the browser's order, that is one of
 * the game's in any regional variant (es-AR is Spanish, fr-BE French), else English.
 * @param preferred The browser's preferred language tags, most preferred first.
 */
export function pickLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const primary = tag.trim().split(/[-_]/)[0]?.toLowerCase()
    if (isLanguage(primary)) {
      return primary
    }
  }
  return DEFAULT_LANGUAGE
}

/** The language the game speaks */
export function activeLanguage(): Language {
  return current
}

/**
 * Makes the game speak a language, and tells the page so assistive technology reads it right. The page sets it once as
 * it opens; tests set it to check a language.
 * @param language The language to speak.
 */
export function setLanguage(language: Language): void {
  current = language
  document.documentElement.lang = language
}

/** The languages the browser prefers, most preferred first; its one language where it lists none */
function browserLanguages(): readonly string[] {
  if (navigator.languages.length > 0) {
    return navigator.languages
  }
  return navigator.language === '' ? [] : [navigator.language]
}

/** The game's language for the browser's preferred languages */
export function browserLanguage(): Language {
  return pickLanguage(browserLanguages())
}

/** The language `?lang=` in the address forces on the dev server, or null where it forces none */
export function forcedLanguage(): Language | null {
  const forced = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('lang') : null
  return isLanguage(forced) ? forced : null
}

/**
 * Picks the language as the page opens, before any component reads a word: the one the dev server's address forces,
 * else the browser's. The player's own choice, where they made one, then replaces it.
 */
export function loadLanguage(): void {
  setLanguage(forcedLanguage() ?? browserLanguage())
}

loadLanguage()
