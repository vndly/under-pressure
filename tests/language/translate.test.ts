import {describe, it, expect, afterEach} from 'vitest'
import {DEFAULT_LANGUAGE, LANGUAGES, setLanguage} from '@/language/language'
import {blankNames, DICTIONARIES, fillBlanks, formatNumber, translate, type MessageKey} from '@/language/translate'

describe('translate', () => {
  afterEach(() => {
    setLanguage(DEFAULT_LANGUAGE)
  })

  describe('dictionaries', () => {
    const englishKeys = Object.keys(DICTIONARIES.en).sort()

    it.each(LANGUAGES)('should hold in %s exactly the lines English holds', (language) => {
      expect(Object.keys(DICTIONARIES[language]).sort()).toEqual(englishKeys)
    })

    it.each(LANGUAGES)('should give every line words in %s', (language) => {
      const blank = Object.entries(DICTIONARIES[language]).filter(([
        , text,
      ]) => text.trim() === '')
      expect(blank).toEqual([])
    })

    it.each(LANGUAGES)('should give each line in %s the same blanks as in English', (language) => {
      const mismatched = Object.entries(DICTIONARIES[language])
        .map(([
          key,
          text,
        ]) => {
          const english = Object.entries(DICTIONARIES.en).find(([englishKey]) => englishKey === key)?.[1] ?? ''
          return {
            key: key,
            blanks: blankNames(text).sort(),
            englishBlanks: blankNames(english).sort(),
          }
        })
        .filter((line) => line.blanks.join() !== line.englishBlanks.join())
      expect(mismatched).toEqual([])
    })
  })

  describe('translate', () => {
    it('should give a line in the active language with its blanks filled, numbers as the language writes them', () => {
      setLanguage('fr')

      expect(translate('resource.gold')).toBe('Or')
      expect(translate('tweak.percent', {
        value: 2.5,
      })).toBe('2,5\u00a0%')
    })

    it('should read a key no dictionary holds as the key, as one built from an id another version sent', () => {
      expect(translate('tool.wrench' as MessageKey)).toBe('tool.wrench')
    })
  })

  describe('fillBlanks', () => {
    it('should fill every named blank, each as often as it appears', () => {
      expect(fillBlanks('{name} and {name} in {room}', {
        name: 'Ana',
        room: 'the engine room',
      })).toBe('Ana and Ana in the engine room')
    })

    it('should leave a blank with no value as written', () => {
      expect(fillBlanks('Fire in {room}', {})).toBe('Fire in {room}')
    })
  })

  describe('blankNames', () => {
    it('should list a line\'s blanks in order', () => {
      expect(blankNames('{units} × {name}: ${value}')).toEqual([
        'units',
        'name',
        'value',
      ])
    })
  })

  describe('formatNumber', () => {
    it('should write a decimal point in English', () => {
      expect(formatNumber(2.5)).toBe('2.5')
    })

    it.each([
      'es',
      'fr',
    ] as const)('should write a decimal comma in %s, with no thousands separator', (language) => {
      setLanguage(language)

      expect(formatNumber(2.5)).toBe('2,5')
      expect(formatNumber(12000)).toBe('12000')
    })
  })
})
