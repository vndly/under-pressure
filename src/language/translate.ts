/**
 * The game's words in its three languages, one JSON file each with the same keys, and the lookup that hands out the
 * active language's. A line may hold named blanks, such as `{room}`, filled in when it is looked up.
 *
 * Look words up while a component sets up or draws, never at a module's top level: modules load before the page picks
 * its language, and tests switch languages after loading them.
 */
import english from '@/language/en.json'
import french from '@/language/fr.json'
import spanish from '@/language/es.json'
import {activeLanguage, type Language} from '@/language/language'

/** The name of a line in the dictionaries */
export type MessageKey = keyof typeof english

/** A line's words for each language; the build fails when Spanish or French misses a line English has */
export const DICTIONARIES: Record<Language, Record<MessageKey, string>> = {
  en: english,
  es: spanish,
  fr: french,
}

/** The values that fill a line's named blanks */
export type BlankValues = Record<string, string | number>

/**
 * A line's words with its named blanks filled; a blank with no value stays as written.
 * @param text The line's words, blanks such as `{room}` included.
 * @param values The value of each blank, by name.
 */
export function fillBlanks(text: string, values: BlankValues): string {
  return text.replace(/\{(\w+)\}/g, (blank, name: string) => {
    const value = values[name]
    return value === undefined ? blank : String(value)
  })
}

/**
 * The names of the blanks a line holds, in the order they appear.
 * @param text The line's words.
 */
export function blankNames(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '')
}

/**
 * A line in the active language, its blanks filled. A key no dictionary holds, such as one built from an id another
 * version of the game sent in crew play, reads as the key itself rather than failing the screen that shows it.
 * @param key The line's name.
 * @param values The value of each of its blanks, by name; numbers are written as the language writes them.
 */
export function translate(key: MessageKey, values: BlankValues = {}): string {
  const written: BlankValues = {}
  for (const [
    name,
    value,
  ] of Object.entries(values)) {
    written[name] = typeof value === 'number' ? formatNumber(value) : value
  }
  const line: string | undefined = DICTIONARIES[activeLanguage()][key]
  return fillBlanks(line ?? key, written)
}

/**
 * A number as the active language writes it: a decimal comma in Spanish and French, a point in English, and never a
 * thousands separator, so a figure keeps the width it has in English.
 * @param value The number.
 */
export function formatNumber(value: number): string {
  const written = String(value)
  return activeLanguage() === 'en' ? written : written.replace('.', ',')
}
