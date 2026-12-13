import {describe, it, expect, vi, afterEach} from 'vitest'
import {panelWear} from '@/components/rooms/panel_wear'

/** What the stand-in graphics card's context says of itself */
interface ContextState {
  lost: boolean // whether the context is lost
  canvases: HTMLCanvasElement[] // each canvas a context was made on, in order
}

/**
 * A stand-in WebGL2 context that takes every call: its programs link, it offers 4 samples a pixel, and it is lost
 * while the state says so.
 * @param state What it says of itself.
 */
function glContext(state: ContextState): WebGL2RenderingContext {
  const answers: Record<string, () => unknown> = {
    isContextLost: () => state.lost,
    getProgramParameter: () => true,
    getInternalformatParameter: () => new Int32Array([4]),
    getParameter: () => 4096,
  }
  const context: object = new Proxy({}, {
    get: (_, property) => {
      const name = String(property)
      // Constants, and the size of what it draws into
      if (/^[A-Z0-9_]+$/.test(name) || name === 'drawingBufferHeight') {
        return 1
      }
      return answers[name] ?? (() => ({}))
    },
  })
  return context as WebGL2RenderingContext
}

/**
 * Lets the browser make WebGL2 contexts on canvases off the page, and hands each piece over as a picture.
 * @returns What the contexts say of themselves.
 */
function enableWebGl(): ContextState {
  const state: ContextState = {
    lost: false,
    canvases: [],
  }
  vi.stubGlobal('WebGL2RenderingContext', class {})
  vi.stubGlobal('OffscreenCanvas', undefined)
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({
    close: () => undefined,
  }))
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind !== 'webgl2') {
      return null
    }
    state.canvases.push(this)
    return glContext(state)
  } as HTMLCanvasElement['getContext'])
  return state
}

/**
 * The module afresh, with no context made yet.
 */
async function freshGl() {
  vi.resetModules()
  return await import('@/components/rooms/wear_gl')
}

const COLORS = {
  panel: 'rgba(108, 114, 118, 1)',
  light: 'rgba(214, 216, 210, 1)',
  dark: 'rgba(22, 23, 22, 1)',
  steel: 'rgba(160, 166, 170, 1)',
  rust: 'rgba(140, 70, 40, 1)',
  grime: 'rgba(60, 50, 40, 1)',
}

const AREA = {
  x: 0,
  y: 0,
  width: 40,
  height: 30,
}

describe('wear_gl', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('should give no pieces where WebGL2 is missing, so the plain paint shows', async () => {
    const wear = panelWear(40, 30, [], 'No WebGL2', 8)
    vi.stubGlobal('WebGL2RenderingContext', undefined)
    const missing = await freshGl()

    expect(missing.panelWearOnGl(wear, 40, 30, 1, COLORS)).toBeNull()
    expect(await missing.wrinkleTileOnGl(1, COLORS.light, COLORS.dark)).toBeNull()

    // A browser that knows WebGL2 but won't make a context gives none either
    vi.stubGlobal('WebGL2RenderingContext', class {})
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const refused = await freshGl()

    expect(refused.panelWearOnGl(wear, 40, 30, 1, COLORS)).toBeNull()
    expect(await refused.wrinkleTileOnGl(1, COLORS.light, COLORS.dark)).toBeNull()
  })

  it('should give no pieces once the context is lost, and paint again once it is restored', async () => {
    const state = enableWebGl()
    const {
      panelWearOnGl,
    } = await freshGl()
    const wear = panelWear(40, 30, [], 'Lost context', 8)
    const before = panelWearOnGl(wear, 40, 30, 1, COLORS)
    expect(await before?.paint(AREA)).toMatchObject({
      width: 40,
      height: 30,
    })

    state.lost = true
    const canvas = state.canvases[0]
    canvas?.dispatchEvent(new Event('webglcontextlost', {
      cancelable: true,
    }))

    expect(await before?.paint(AREA)).toBeNull()
    expect(panelWearOnGl(wear, 40, 30, 1, COLORS)).toBeNull()

    state.lost = false
    canvas?.dispatchEvent(new Event('webglcontextrestored'))
    const after = panelWearOnGl(wear, 40, 30, 2, COLORS)

    expect(await after?.paint(AREA)).toMatchObject({
      width: 80,
      height: 60,
    })
  })
})
