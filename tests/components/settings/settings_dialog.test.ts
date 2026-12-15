import {describe, it, expect, afterEach, beforeEach} from 'vitest'
import {enableAutoUnmount, mount} from '@vue/test-utils'
import SettingsDialog from '@/components/settings/settings_dialog.vue'
import {activeLanguage} from '@/language/language'
import {loadChosenLanguage, takeLanguageChosen} from '@/settings/chosen_language'
import {loadPlayerName, playerName, savePlayerName} from '@/settings/player_name'

/**
 * Mounts the dialog on the page, so it can take the keyboard.
 */
function mountDialog() {
  return mount(SettingsDialog, {
    attachTo: document.body,
  })
}

/**
 * Finds a button by its text.
 * @param wrapper The mounted dialog.
 * @param text What the button says.
 */
function button(wrapper: ReturnType<typeof mountDialog>, text: string) {
  const found = wrapper.findAll('button').find((candidate) => candidate.text() === text)
  if (found === undefined) {
    throw new Error(`No button saying ${text}`)
  }
  return found
}

describe('SettingsDialog', () => {
  enableAutoUnmount(afterEach)

  beforeEach(() => {
    window.localStorage.clear()
    loadPlayerName()
    savePlayerName('Ada')
  })

  afterEach(() => {
    window.localStorage.clear()
    loadPlayerName()
    loadChosenLanguage()
    takeLanguageChosen()
  })

  it('should be a dialog named Settings, its keyboard in the name field holding the current name', () => {
    const wrapper = mountDialog()
    const dialog = wrapper.get('[role="dialog"]')

    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(wrapper.get(`#${dialog.attributes('aria-labelledby')}`).text()).toBe('Settings')
    expect(wrapper.get('input').element.value).toBe('Ada')
    expect(document.activeElement).toBe(wrapper.get('input').element)
  })

  it('should keep a new name, then close', async () => {
    const wrapper = mountDialog()

    await wrapper.get('input').setValue(' Grace ')
    await button(wrapper, 'Save name').trigger('submit')

    expect(playerName.value).toBe('Grace')
    loadPlayerName()
    expect(playerName.value).toBe('Grace')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('should offer each language in its own words, the one spoken pressed', () => {
    const wrapper = mountDialog()
    const keys = wrapper.findAll('.settings-language-key')

    expect(wrapper.get('[role="group"]').attributes('aria-labelledby')).toBe('settings-language-label')
    expect(wrapper.get('#settings-language-label').text()).toBe('Language')
    expect(keys.map((key) => `${key.text()} ${key.attributes('lang')} ${key.attributes('aria-pressed')}`)).toEqual([
      'English en true',
      'Español es false',
      'Français fr false',
    ])
  })

  it('should speak the language chosen, keep it for the next visit, then close', async () => {
    const wrapper = mountDialog()

    await button(wrapper, 'Español').trigger('click')

    expect(activeLanguage()).toBe('es')
    expect(wrapper.emitted('close')).toHaveLength(1)
    loadChosenLanguage()
    expect(activeLanguage()).toBe('es')
  })

  it('should not save a blank name', async () => {
    const wrapper = mountDialog()

    await wrapper.get('input').setValue('  ')

    expect(button(wrapper, 'Save name').attributes('disabled')).toBeDefined()
    await wrapper.get('form').trigger('submit')
    expect(playerName.value).toBe('Ada')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('should close without saving on Cancel or Escape', async () => {
    const wrapper = mountDialog()
    await wrapper.get('input').setValue('Grace')

    await button(wrapper, 'Cancel').trigger('click')
    await wrapper.get('input').trigger('keydown', {
      key: 'Escape',
    })

    expect(wrapper.emitted('close')).toHaveLength(2)
    expect(playerName.value).toBe('Ada')
  })

  it('should close on Escape after a click on its background took the keyboard out of the field', () => {
    const wrapper = mountDialog()
    wrapper.get('input').element.blur()
    expect(document.activeElement).toBe(document.body)

    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
    }))

    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('should stop listening for Escape once it is gone', () => {
    const wrapper = mountDialog()
    wrapper.unmount()

    window.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape',
    }))

    expect(wrapper.emitted('close')).toBeUndefined()
  })
})
