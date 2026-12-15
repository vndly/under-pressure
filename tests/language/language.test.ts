import {describe, it, expect, afterEach} from 'vitest'
import {activeLanguage, DEFAULT_LANGUAGE, pickLanguage, setLanguage} from '@/language/language'

describe('language', () => {
  afterEach(() => {
    setLanguage(DEFAULT_LANGUAGE)
  })

  describe('pickLanguage', () => {
    it.each([
      [
        ['es-AR'],
        'es',
      ],
      [
        ['es-ES'],
        'es',
      ],
      [
        ['es'],
        'es',
      ],
      [
        ['fr-FR'],
        'fr',
      ],
      [
        ['fr-BE'],
        'fr',
      ],
      [
        ['FR_ca'],
        'fr',
      ],
      [
        ['en-GB'],
        'en',
      ],
    ])('should speak a regional variant %j in its language, %s', (preferred, language) => {
      expect(pickLanguage(preferred)).toBe(language)
    })

    it('should take the first of the game\'s languages in the browser\'s order, past ones it doesn\'t speak', () => {
      expect(pickLanguage([
        'de-DE',
        'fr-FR',
        'es-ES',
      ])).toBe('fr')
    })

    it('should keep the browser\'s order between two of the game\'s languages', () => {
      expect(pickLanguage([
        'en-US',
        'es-MX',
      ])).toBe('en')
    })

    it('should fall back to English when the browser prefers none of the game\'s languages', () => {
      expect(pickLanguage([
        'de-DE',
        'pt-BR',
      ])).toBe('en')
    })

    it('should fall back to English when the browser lists no language', () => {
      expect(pickLanguage([])).toBe('en')
    })
  })

  describe('setLanguage', () => {
    it('should speak the language set and tell the page', () => {
      setLanguage('fr')

      expect(activeLanguage()).toBe('fr')
      expect(document.documentElement.lang).toBe('fr')
    })
  })
})
