import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest'
import {activeLanguage} from '@/language/language'
import {chooseLanguage, loadChosenLanguage, spokenLanguage, takeLanguageChosen} from '@/settings/chosen_language'

describe('chosen language', () => {
  beforeEach(() => {
    window.localStorage.clear()
    loadChosenLanguage()
    takeLanguageChosen()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
    loadChosenLanguage()
    takeLanguageChosen()
  })

  describe('loadChosenLanguage', () => {
    it('should speak the browser\'s language until the player chooses one', () => {
      expect(activeLanguage()).toBe('en')
      expect(spokenLanguage.value).toBe('en')
    })

    it('should speak the language the player chose on an earlier visit over the browser\'s', () => {
      window.localStorage.setItem('underpressure.language', 'fr')

      loadChosenLanguage()

      expect(activeLanguage()).toBe('fr')
      expect(spokenLanguage.value).toBe('fr')
      expect(document.documentElement.lang).toBe('fr')
    })

    it('should speak the browser\'s language when the one kept is not the game\'s', () => {
      window.localStorage.setItem('underpressure.language', 'de')

      loadChosenLanguage()

      expect(activeLanguage()).toBe('en')
    })

    it('should speak the browser\'s language when the browser won\'t let the page read its storage', () => {
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => {
          throw new Error('SecurityError')
        }),
      })

      loadChosenLanguage()

      expect(activeLanguage()).toBe('en')
    })
  })

  describe('chooseLanguage', () => {
    it('should speak the language chosen at once, and on the next visit', () => {
      chooseLanguage('es')
      expect(activeLanguage()).toBe('es')
      expect(spokenLanguage.value).toBe('es')

      loadChosenLanguage()
      expect(activeLanguage()).toBe('es')
    })

    it('should speak the language chosen for this visit when the browser won\'t store it', () => {
      vi.stubGlobal('localStorage', {
        getItem: vi.fn(() => null),
        setItem: vi.fn(() => {
          throw new Error('QuotaExceededError')
        }),
      })

      chooseLanguage('fr')

      expect(activeLanguage()).toBe('fr')
      expect(spokenLanguage.value).toBe('fr')
    })
  })

  describe('takeLanguageChosen', () => {
    it('should tell once that the player chose another language', () => {
      chooseLanguage('es')

      expect(takeLanguageChosen()).toBe(true)
      expect(takeLanguageChosen()).toBe(false)
    })

    it('should tell nothing when the player chose the language already spoken', () => {
      chooseLanguage('en')

      expect(takeLanguageChosen()).toBe(false)
    })
  })
})
