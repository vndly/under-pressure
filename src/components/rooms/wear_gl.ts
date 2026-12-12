/**
 * Works out and draws the wear on the graphics card with WebGL2, a piece at a time, handing each piece over as a
 * picture (an ImageBitmap) for the encoder pool's threads to read and turn into a PNG picture, so the page never waits
 * for the graphics card nor copies its pixels. The per-point fields (the wrinkle relief, the paint rubbed and worn
 * through, the grime) are worked out in fragment shaders from the same lattices and amounts as the wear modules; the
 * marks the wear modules plan (blooms, streaks, chips and scratches) are drawn as triangles, their edges smoothed by
 * multisampling. One context is shared by every painting. Without WebGL2, or once its context is lost, nothing is
 * painted, and the rooms keep their plain paint.
 */
import {colorChannels} from '@/components/displays/canvas_support'
import type {PieceArea} from '@/components/rooms/panel_paint'
import {EDGE_REACH, FINISH, RUB_REACH, TEXTURE_TILE_SIZE, wrinkleLattices, type Chip, type Lattice, type PanelWear, type Scratch, type Streak} from '@/components/rooms/panel_wear'

const MOST_SAMPLES = 16 // the most samples a pixel's edges are smoothed with, where the graphics card offers them
const FLOATS_A_VERTEX = 10 // a mark's corner: its place (2), colour and opacity (4), and its radial fade (4)
const DEVICE_PIXELS_A_SEGMENT = 1.5 // a curve is cut into straight segments about this long on the picture
const STREAK_SEGMENTS = 16 // the bands a streak is cut into down its length
const CAP_SEGMENTS = 4 // the segments of a scratch's round end
const GRIME_STEP = 4 // CSS pixels between grime samples: grime is soft, so it is worked out coarse and smoothed, as panel_paint.ts does

/** A colour's channels, each from 0 to 1 */
type Rgb = readonly [number, number, number]

/** The worn paint's colours, as the tokens give them */
export interface WearColors {
  panel: string // the paint
  light: string // light on the paint
  dark: string // shade on it
  steel: string // bare steel through it
  rust: string
  grime: string
}

/** A piece drawn on the graphics card, as a picture */
export interface GlPiece {
  picture: ImageBitmap // the piece from its top left corner, premultiplied; it may be larger than the piece
  width: number // the piece's width, in device pixels
  height: number // its height
}

/** A picture worked out on the graphics card, ready to be drawn a piece at a time */
export interface GlPicture {
  paint: (area: PieceArea) => Promise<GlPiece | null> // draws a piece at once and hands it over; null once the context is lost
  free: () => void // lets the graphics card's copies of the picture's data go
}

/** A compiled program */
interface Program {
  program: WebGLProgram
  uniform: (name: string) => WebGLUniformLocation | null // a uniform's place, null where the shader doesn't use it
}

/** Where a piece is drawn: a multisampled buffer, and the same resolved, one colour a pixel */
interface Targets {
  width: number // device pixels across each holds
  height: number // device pixels down
  sampled: WebGLFramebuffer // draws with smoothed edges
  sampledBuffer: WebGLRenderbuffer
  resolved: WebGLFramebuffer // the drawing, one colour a pixel
  resolvedTexture: WebGLTexture
}

/** The shared context and what it has compiled */
interface Painter {
  gl: WebGL2RenderingContext
  canvas: OffscreenCanvas | HTMLCanvasElement // its own canvas, off the page, each piece handed over from it
  samples: number // samples a pixel, for smoothed edges
  empty: WebGLVertexArrayObject // no attributes, for the passes over a whole piece
  panelGrime: Program // a panel's grime, worked out coarse
  panelField: Program // a panel's worn paint over its grime
  marks: Program // the planned marks
  wrinkle: Program // the wrinkle tile
  targets: Targets | null // sized for the largest piece drawn so far
}

let painter: Painter | null | undefined // undefined until first asked for; null where WebGL2 can't be had
let contextLost = false // whether the context is lost, until the browser restores it

/**
 * A number as a GLSL float literal.
 * @param value The number.
 */
function glFloat(value: number): string {
  return Number.isInteger(value) ? `${value}.0` : String(value)
}

/**
 * A colour's channels, each from 0 to 1.
 * @param color A CSS colour.
 */
function rgbOf(color: string): Rgb {
  const [
    red,
    green,
    blue,
  ] = colorChannels(color)
  return [
    red / 255,
    green / 255,
    blue / 255,
  ]
}

// ==== Shaders ====

/** Covers the whole target with one triangle */
const WHOLE_VERTEX = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`

/** Value noise on a wrapping lattice of values held in a one-channel float texture, as panel_wear.ts works it out */
const LATTICE_NOISE = `
float latticeNoise(sampler2D lattice, vec2 point) {
  ivec2 period = textureSize(lattice, 0);
  vec2 cell = floor(point);
  vec2 along = point - cell;
  along = along * along * along * (along * (along * 6.0 - 15.0) + 10.0);
  ivec2 first = ivec2(mod(cell, vec2(period))) % period;
  ivec2 next = (first + 1) % period;
  float topLeft = texelFetch(lattice, first, 0).r;
  float topRight = texelFetch(lattice, ivec2(next.x, first.y), 0).r;
  float bottomLeft = texelFetch(lattice, ivec2(first.x, next.y), 0).r;
  float bottomRight = texelFetch(lattice, next, 0).r;
  float top = topLeft + (topRight - topLeft) * along.x;
  float bottom = bottomLeft + (bottomRight - bottomLeft) * along.x;
  return top + (bottom - top) * along.y;
}`

/** What a panel's grime and worn paint are worked out from, and the helpers both use, as panel_wear.ts has them */
const PANEL_COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D noiseLattice;
uniform sampler2D detailLattice;
uniform sampler2D controls; // row 0: each control's left, top, width and height; row 1: 0 for a wheel, 1 for the rest
uniform int controlCount;
uniform vec2 noiseOffset;
uniform vec2 panelSize;
uniform float corner;
out vec4 color;

const float EDGE_REACH = ${glFloat(EDGE_REACH)};
const float RUB_REACH = ${glFloat(RUB_REACH)};
const float POLISH = ${glFloat(FINISH.polish)};
const float EDGES = ${glFloat(FINISH.edges)};
const float GRIME = ${glFloat(FINISH.grime)};
const float GRIME_STEP = ${glFloat(GRIME_STEP)};
${LATTICE_NOISE}

float fbm(vec2 point, float frequency) {
  vec2 cell = point * frequency + noiseOffset;
  return latticeNoise(noiseLattice, cell) * 0.6 + latticeNoise(detailLattice, cell * 2.1) * 0.3 + latticeNoise(noiseLattice, cell * 4.3) * 0.1;
}

float cover(float under, float over) {
  return over + under * (1.0 - over);
}

// How far in from the nearest edge, round the rounded corners, and how hard that edge is worn
vec2 edgeAt(vec2 point) {
  float across = min(point.x, panelSize.x - point.x);
  float down = min(point.y, panelSize.y - point.y);
  float wear = 1.0;
  if (down < across) {
    wear = panelSize.y - point.y < point.y ? 1.35 : 0.7;
  }
  if (across < corner * 3.0 && down < corner * 3.0) {
    wear = 1.5;
  }
  if (across < corner && down < corner) {
    return vec2(corner - length(vec2(corner - across, corner - down)), wear);
  }
  return vec2(min(across, down), wear);
}

// How far a point lies outside a control: from a wheel's rim, or from the box of anything else
float awayFrom(int index, vec2 point) {
  vec4 box = texelFetch(controls, ivec2(index, 0), 0);
  float kind = texelFetch(controls, ivec2(index, 1), 0).r;
  vec2 centre = box.xy + box.zw / 2.0;
  if (kind < 0.5) {
    return length(point - centre) - min(box.z, box.w) / 2.0;
  }
  return max(abs(point.x - centre.x) - box.z / 2.0, abs(point.y - centre.y) - box.w / 2.0);
}
`

/**
 * A panel's grime, worked out every GRIME_STEP CSS pixels into a small one-channel texture that is smoothed over the
 * panel, as panel_paint.ts lays it: grime is soft
 */
const PANEL_GRIME_FRAGMENT = `${PANEL_COMMON}
void main() {
  vec2 point = floor(gl_FragCoord.xy) * GRIME_STEP;
  float distance = edgeAt(point).x;
  float low = pow(point.y / panelSize.y, 1.7);
  float cloud = fbm(point, 0.018);
  float smear = fbm(vec2(point.x, point.y * 0.25), 0.06);
  float level = 0.1 + 0.6 * low * cloud + 0.55 * exp(-distance / 14.0) * smear + 0.3 * cloud * cloud * smear;
  // Grease left by hands round the controls they work
  for (int i = 0; i < controlCount; i++) {
    float away = awayFrom(i, point);
    if (away > 0.0 && away < RUB_REACH) {
      level += 0.25 * (1.0 - away / RUB_REACH) * smear;
    }
  }
  color = vec4(min(150.0 / 255.0, level * GRIME * 0.62));
}`

/** A panel's grime with its paint rubbed and worn through laid over it, premultiplied, as panel_paint.ts lays them */
const PANEL_FIELD_FRAGMENT = `${PANEL_COMMON}
uniform sampler2D grimeMap; // the grime, every GRIME_STEP CSS pixels
uniform vec2 origin; // the piece's top left corner, in CSS pixels
uniform float ratio; // device pixels per CSS pixel
uniform vec3 grimeColor;
uniform vec3 paintColor;
uniform vec3 lightColor;
uniform vec3 darkColor;
uniform vec3 steelColor;

// The paint's rub, sheen, rim and bare steel at a point
vec4 surfaceAt(vec2 point) {
  float rub = 0.0;
  float sheen = 0.0;
  float rim = 0.0;
  float bare = 0.0;
  // Paint rubbed thin and smooth where hands work the controls, and through to the steel where they rub hardest
  for (int i = 0; i < controlCount; i++) {
    float away = awayFrom(i, point);
    if (away < RUB_REACH) {
      float near = 1.0 - smoothstep(0.0, RUB_REACH, away);
      float rubbed = near * POLISH * (0.6 + 0.4 * fbm(point, 0.09));
      rub = cover(rub, rubbed * 0.9);
      sheen = cover(sheen, rubbed * 0.16);
      float worn = fbm(point + vec2(300.0, 0.0), 0.16);
      float through = near * near * POLISH * (0.1 + 1.5 * worn * worn);
      rim = cover(rim, (smoothstep(0.5, 0.56, through) - smoothstep(0.56, 0.6, through)) * 0.3);
      bare = cover(bare, smoothstep(0.56, 0.6, through) * 0.85);
    }
  }
  // Paint worn off the edges: first thinned, then through to the steel, in patches
  vec2 edge = edgeAt(point);
  if (edge.x < EDGE_REACH) {
    float hug = exp(-edge.x / (2.5 + 6.0 * EDGES));
    float patchy = clamp((fbm(point, 0.11) - 0.5) * 2.2 + 0.5, 0.0, 1.0);
    float worn = hug * edge.y * EDGES * (0.15 + 1.6 * patchy * patchy) + (latticeNoise(detailLattice, point * 0.5) - 0.5) * 0.14 * hug;
    sheen = cover(sheen, smoothstep(0.2, 0.45, worn) * 0.12);
    rim = cover(rim, (smoothstep(0.43, 0.5, worn) - smoothstep(0.5, 0.53, worn)) * 0.4);
    bare = cover(bare, cover(smoothstep(0.5, 0.53, worn) * 0.95, smoothstep(0.68, 0.72, worn) * 0.9));
  }
  return vec4(rub, sheen, rim, bare);
}

void layOver(inout vec3 laid, inout float alpha, vec3 over, float coverage) {
  laid = over * coverage + laid * (1.0 - coverage);
  alpha = coverage + alpha * (1.0 - coverage);
}

void main() {
  vec2 point = origin + gl_FragCoord.xy / ratio;
  float grime = texture(grimeMap, point / (vec2(textureSize(grimeMap, 0)) * GRIME_STEP)).r;
  vec4 worn = surfaceAt(point);
  vec3 laid = vec3(0.0);
  float alpha = 0.0;
  layOver(laid, alpha, paintColor, worn.x);
  layOver(laid, alpha, lightColor, worn.y);
  layOver(laid, alpha, darkColor, worn.z);
  layOver(laid, alpha, steelColor, worn.w);
  color = vec4(laid + grimeColor * grime * (1.0 - alpha), alpha + grime * (1.0 - alpha));
}`

/** Places a mark's corners on the piece */
const MARKS_VERTEX = `#version 300 es
layout(location = 0) in vec2 position;
layout(location = 1) in vec4 tint;
layout(location = 2) in vec4 radial;
uniform vec2 origin; // the piece's top left corner, in CSS pixels
uniform float ratio; // device pixels per CSS pixel
uniform vec2 targetSize; // the piece, in device pixels
out vec4 markTint;
out vec4 markRadial;
out vec2 markPoint;
void main() {
  vec2 device = (position - origin) * ratio;
  gl_Position = vec4(device / targetSize * 2.0 - 1.0, 0.0, 1.0);
  markTint = tint;
  markRadial = radial;
  markPoint = position;
}`

/** Fills a mark, faded out from a centre where it has a radial fade, premultiplied */
const MARKS_FRAGMENT = `#version 300 es
precision highp float;
in vec4 markTint;
in vec4 markRadial; // the fade's centre, where it starts and where it ends; no fade where it ends at 0
in vec2 markPoint;
out vec4 color;
void main() {
  float alpha = markTint.a;
  if (markRadial.w > 0.0) {
    float distance = length(markPoint - markRadial.xy);
    alpha *= 1.0 - clamp((distance - markRadial.z) / (markRadial.w - markRadial.z), 0.0, 1.0);
  }
  color = vec4(markTint.rgb * alpha, alpha);
}`

/**
 * The wrinkle tile, as panel_wear.ts works it out: light where the relief catches the light, shade where it doesn't;
 * premultiplied
 */
const WRINKLE_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D fine;
uniform sampler2D finer;
uniform sampler2D warpX;
uniform sampler2D warpY;
uniform sampler2D flake;
uniform float size; // the tile's side, in device pixels
uniform vec3 lightColor;
uniform vec3 darkColor;
out vec4 color;

const float RELIEF = ${glFloat(FINISH.relief)};
const float TILE = ${glFloat(TEXTURE_TILE_SIZE)};
${LATTICE_NOISE}

float heightAt(vec2 pixel) {
  vec2 place = pixel / size;
  float ridges = float(textureSize(fine, 0).x);
  float warpCells = float(textureSize(warpX, 0).x);
  vec2 warped = place + vec2(latticeNoise(warpX, place * warpCells) - 0.5, latticeNoise(warpY, place * warpCells) - 0.5) * 0.06;
  float ridge = 1.0 - abs(latticeNoise(fine, warped * ridges) * 2.0 - 1.0);
  float small = 1.0 - abs(latticeNoise(finer, warped * ridges * 2.0) * 2.0 - 1.0);
  return ridge * ridge * ridge * 0.75 + small * small * small * 0.25;
}

void main() {
  vec2 pixel = floor(gl_FragCoord.xy);
  float left = mod(pixel.x - 1.0 + size, size);
  float right = mod(pixel.x + 1.0, size);
  float above = mod(pixel.y - 1.0 + size, size);
  float below = mod(pixel.y + 1.0, size);
  float slopeX = (heightAt(vec2(right, pixel.y)) - heightAt(vec2(left, pixel.y))) / 2.0;
  float slopeY = (heightAt(vec2(pixel.x, below)) - heightAt(vec2(pixel.x, above))) / 2.0;
  float ridges = float(textureSize(fine, 0).x);
  float albedo = (latticeNoise(flake, pixel / size * ridges * 4.0) - 0.5) * 0.25;
  float shade = (-0.35 * slopeX + 0.94 * slopeY) * 0.55 * size / TILE;
  float tone = (shade * 0.55 + albedo * 0.35) * RELIEF;
  float alpha = min(235.0 / 255.0, abs(tone));
  color = vec4((tone > 0.0 ? lightColor : darkColor) * alpha, alpha);
}`

// ==== The context ====

/**
 * Compiles a program; null, saying why on the console, where it won't compile.
 * @param gl The context.
 * @param vertexSource The vertex shader.
 * @param fragmentSource The fragment shader.
 */
function compile(gl: WebGL2RenderingContext, vertexSource: string, fragmentSource: string): Program | null {
  const program = gl.createProgram()
  const shaders: [number, string][] = [
    [
      gl.VERTEX_SHADER,
      vertexSource,
    ],
    [
      gl.FRAGMENT_SHADER,
      fragmentSource,
    ],
  ]
  for (const [
    kind,
    source,
  ] of shaders) {
    const shader = gl.createShader(kind)
    if (shader === null) {
      return null
    }
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) {
    if (!gl.isContextLost()) {
      console.error('A wear shader would not compile:', gl.getProgramInfoLog(program))
    }
    gl.deleteProgram(program)
    return null
  }
  const places = new Map<string, WebGLUniformLocation | null>()
  return {
    program: program,
    uniform: (name) => {
      let place = places.get(name)
      if (place === undefined) {
        place = gl.getUniformLocation(program, name)
        places.set(name, place)
      }
      return place
    },
  }
}

/**
 * The most samples a pixel the context offers for its colour buffers, up to MOST_SAMPLES.
 * @param gl The context.
 */
function samplesOf(gl: WebGL2RenderingContext): number {
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null
  let best = 0
  for (const count of offered ?? []) {
    if (count <= MOST_SAMPLES && count > best) {
      best = count
    }
  }
  return best
}

/**
 * A WebGL2 context of its own, on a canvas kept off the page, that marks itself lost when the browser takes it away;
 * null where the browser has no WebGL2.
 */
function newContext(): {gl: WebGL2RenderingContext,
  canvas: OffscreenCanvas | HTMLCanvasElement} | null {
  const options: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
  }
  let canvas: OffscreenCanvas | HTMLCanvasElement
  let gl: WebGL2RenderingContext | null
  try {
    if (typeof OffscreenCanvas === 'undefined') {
      const element = document.createElement('canvas')
      canvas = element
      gl = element.getContext('webgl2', options)
    } else {
      const offscreen = new OffscreenCanvas(1, 1)
      canvas = offscreen
      gl = offscreen.getContext('webgl2', options)
    }
  } catch {
    return null
  }
  if (gl === null) {
    return null
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    // Asks the browser to restore it; painting meanwhile gives nothing
    event.preventDefault()
    contextLost = true
    painter = undefined
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
  })
  return {
    gl: gl,
    canvas: canvas,
  }
}

/**
 * Makes the shared context and compiles its programs; null where WebGL2 can't be had.
 */
function newPainter(): Painter | null {
  const context = newContext()
  if (context === null) {
    return null
  }
  const gl = context.gl
  const empty = gl.createVertexArray()
  const panelGrime = compile(gl, WHOLE_VERTEX, PANEL_GRIME_FRAGMENT)
  const panelField = compile(gl, WHOLE_VERTEX, PANEL_FIELD_FRAGMENT)
  const marks = compile(gl, MARKS_VERTEX, MARKS_FRAGMENT)
  const wrinkle = compile(gl, WHOLE_VERTEX, WRINKLE_FRAGMENT)
  if (panelGrime === null || panelField === null || marks === null || wrinkle === null) {
    return null
  }
  return {
    gl: gl,
    canvas: context.canvas,
    samples: samplesOf(gl),
    empty: empty,
    panelGrime: panelGrime,
    panelField: panelField,
    marks: marks,
    wrinkle: wrinkle,
    targets: null,
  }
}

/**
 * The shared painter, made on first use; null without WebGL2, or while its context is lost.
 */
function currentPainter(): Painter | null {
  if (contextLost) {
    return null
  }
  if (painter === undefined) {
    painter = newPainter()
  }
  if (painter !== null && painter.gl.isContextLost()) {
    return null
  }
  return painter
}

/**
 * A texture holding plain colours, one to a pixel, of a size.
 * @param gl The context.
 * @param width Pixels across.
 * @param height Pixels down.
 */
function colorTexture(gl: WebGL2RenderingContext, width: number, height: number): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  return texture
}

/**
 * A framebuffer drawing into a texture.
 * @param gl The context.
 * @param texture The texture.
 */
function framebufferOn(gl: WebGL2RenderingContext, texture: WebGLTexture): WebGLFramebuffer {
  const framebuffer = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  return framebuffer
}

/**
 * Lets a painter's targets go.
 * @param gl The context.
 * @param targets The targets.
 */
function freeTargets(gl: WebGL2RenderingContext, targets: Targets): void {
  gl.deleteFramebuffer(targets.sampled)
  gl.deleteRenderbuffer(targets.sampledBuffer)
  gl.deleteFramebuffer(targets.resolved)
  gl.deleteTexture(targets.resolvedTexture)
}

/**
 * The painter's targets, and its canvas, grown to hold a piece of a size where they are smaller.
 * @param shared The painter.
 * @param width Device pixels across.
 * @param height Device pixels down.
 */
function targetsFor(shared: Painter, width: number, height: number): Targets {
  const current = shared.targets
  if (current !== null && current.width >= width && current.height >= height) {
    return current
  }
  const gl = shared.gl
  if (current !== null) {
    freeTargets(gl, current)
  }
  const grownWidth = Math.max(width, current?.width ?? 0)
  const grownHeight = Math.max(height, current?.height ?? 0)
  const sampledBuffer = gl.createRenderbuffer()
  gl.bindRenderbuffer(gl.RENDERBUFFER, sampledBuffer)
  gl.renderbufferStorageMultisample(gl.RENDERBUFFER, shared.samples, gl.RGBA8, grownWidth, grownHeight)
  const sampled = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, sampled)
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, sampledBuffer)
  const resolvedTexture = colorTexture(gl, grownWidth, grownHeight)
  shared.canvas.width = grownWidth
  shared.canvas.height = grownHeight
  const targets: Targets = {
    width: grownWidth,
    height: grownHeight,
    sampled: sampled,
    sampledBuffer: sampledBuffer,
    resolved: framebufferOn(gl, resolvedTexture),
    resolvedTexture: resolvedTexture,
  }
  shared.targets = targets
  return targets
}

/**
 * A lattice's values as a one-channel float texture, one cell to a texel.
 * @param gl The context.
 * @param lattice The lattice.
 */
function latticeTexture(gl: WebGL2RenderingContext, lattice: Lattice): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, lattice.periodX, lattice.periodY, 0, gl.RED, gl.FLOAT, lattice.values)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  return texture
}

/**
 * Binds textures to the first units, in order, and points a program's samplers at them.
 * @param gl The context.
 * @param program The program.
 * @param samplers Each sampler's name and its texture.
 */
function bindTextures(gl: WebGL2RenderingContext, program: Program, samplers: [string, WebGLTexture][]): void {
  samplers.forEach(([
    name,
    texture,
  ], unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.uniform1i(program.uniform(name), unit)
  })
}

/**
 * Resolves the multisampled drawing into one colour a pixel.
 * @param gl The context.
 * @param targets Its targets.
 * @param width Device pixels across.
 * @param height Device pixels down.
 */
function resolve(gl: WebGL2RenderingContext, targets: Targets, width: number, height: number): void {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.sampled)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, targets.resolved)
  gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
}

/**
 * Hands the resolved piece over as a picture: copied into the canvas's top left corner, the right way up (the
 * targets hold the piece's top row first, a canvas its bottom row), then taken from the canvas without waiting for
 * the graphics card to draw it; null where the browser can't.
 * @param shared The painter.
 * @param targets Its targets.
 * @param width Device pixels across.
 * @param height Device pixels down.
 */
async function handOver(shared: Painter, targets: Targets, width: number, height: number): Promise<GlPiece | null> {
  const gl = shared.gl
  const canvasHeight = gl.drawingBufferHeight
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, targets.resolved)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
  gl.blitFramebuffer(0, 0, width, height, 0, canvasHeight, width, canvasHeight - height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  try {
    const picture = shared.canvas instanceof HTMLCanvasElement ? await createImageBitmap(shared.canvas) : shared.canvas.transferToImageBitmap()
    return {
      picture: picture,
      width: width,
      height: height,
    }
  } catch {
    return null
  }
}

// ==== Marks ====

/**
 * Adds a mark's corner.
 * @param vertices The marks' corners so far.
 * @param x Across, in CSS pixels.
 * @param y Down.
 * @param color Its colour.
 * @param alpha Its opacity.
 * @param radial Where a radial fade has its centre, starts and ends, or nothing for no fade.
 */
function addVertex(vertices: number[], x: number, y: number, color: Rgb, alpha: number, radial: readonly number[] = []): void {
  vertices.push(x, y, color[0], color[1], color[2], alpha, radial[0] ?? 0, radial[1] ?? 0, radial[2] ?? 0, radial[3] ?? 0)
}

/**
 * Adds a bloom of rust round a rivet: a square faded out from the rivet, as a radial gradient from 1 CSS pixel out
 * to its radius.
 * @param vertices The marks' corners so far.
 * @param x The rivet's centre across.
 * @param y Its centre down.
 * @param radius The bloom's reach.
 * @param color Its colour.
 * @param alpha Its opacity at the rivet.
 */
function addBloom(vertices: number[], x: number, y: number, radius: number, color: Rgb, alpha: number): void {
  const fade = [
    x,
    y,
    1,
    radius,
  ]
  const left = x - radius
  const right = x + radius
  const top = y - radius
  const bottom = y + radius
  addVertex(vertices, left, top, color, alpha, fade)
  addVertex(vertices, right, top, color, alpha, fade)
  addVertex(vertices, left, bottom, color, alpha, fade)
  addVertex(vertices, right, top, color, alpha, fade)
  addVertex(vertices, right, bottom, color, alpha, fade)
  addVertex(vertices, left, bottom, color, alpha, fade)
}

/**
 * A point on a quadratic curve.
 * @param from Where it starts, across or down.
 * @param bend Its control point, the same way.
 * @param to Where it ends.
 * @param along How far along, from 0 to 1.
 */
function quadratic(from: number, bend: number, to: number, along: number): number {
  const before = 1 - along
  return before * before * from + 2 * before * along * bend + along * along * to
}

/**
 * Adds a streak running down the paint, wide at its source and fading away, as drawStreak in panel_paint.ts draws
 * it: its sides are quadratic curves whose height grows evenly along them, so it is cut into bands down its length,
 * one at the gradient's middle stop, each band's opacity exact at its corners.
 * @param vertices The marks' corners so far.
 * @param streak The streak.
 * @param color Its colour.
 */
function addStreak(vertices: number[], streak: Streak, color: Rgb): void {
  const {
    x, y, length, width, drift, alpha,
  } = streak
  const heights = new Set<number>([0.35])
  for (let i = 0; i <= STREAK_SEGMENTS; i++) {
    heights.add(i / STREAK_SEGMENTS)
  }
  const steps = [...heights].sort((first, second) => first - second)
  /**
   * The streak's opacity a share of the way down, as its gradient's stops give it.
   * @param along From 0 at its source to 1 at its foot.
   */
  const alphaAt = (along: number): number => along < 0.35 ? alpha * (1 - 0.4 * along / 0.35) : alpha * 0.6 * (1 - (along - 0.35) / 0.65)
  /**
   * The streak's left and right sides a share of the way down.
   * @param along From 0 at its source to 1 at its foot.
   */
  const sidesAt = (along: number): {left: number,
    right: number,
    down: number} => ({
    left: quadratic(x - width / 2, x - width / 2 + drift, x + drift - width * 0.15, along),
    right: quadratic(x + width / 2, x + width / 2 + drift, x + drift + width * 0.15, along),
    down: y + length * along,
  })
  for (let i = 0; i + 1 < steps.length; i++) {
    const upper = steps[i] ?? 0
    const lower = steps[i + 1] ?? 1
    const top = sidesAt(upper)
    const bottom = sidesAt(lower)
    addVertex(vertices, top.left, top.down, color, alphaAt(upper))
    addVertex(vertices, top.right, top.down, color, alphaAt(upper))
    addVertex(vertices, bottom.left, bottom.down, color, alphaAt(lower))
    addVertex(vertices, top.right, top.down, color, alphaAt(upper))
    addVertex(vertices, bottom.right, bottom.down, color, alphaAt(lower))
    addVertex(vertices, bottom.left, bottom.down, color, alphaAt(lower))
  }
}

/**
 * Adds a chip's irregular outline, filled, as traceChip in panel_paint.ts traces it: a fan from its centre, which
 * sees every corner.
 * @param vertices The marks' corners so far.
 * @param chip The chip.
 * @param size Its reach from the centre.
 * @param drop How far below the chip's centre to draw it.
 * @param color Its colour.
 * @param alpha Its opacity.
 */
function addChipShape(vertices: number[], chip: Chip, size: number, drop: number, color: Rgb, alpha: number): void {
  const count = chip.corners.length
  const centreY = chip.y + drop
  /**
   * A corner of the outline, across and down.
   * @param index The corner.
   */
  const cornerAt = (index: number): {x: number,
    y: number} => {
    const angle = (index / count) * Math.PI * 2
    const reach = size * (chip.corners[index % count] ?? 1)
    const localX = Math.cos(angle) * reach
    const localY = Math.sin(angle) * reach * chip.squash
    return {
      x: chip.x + localX * Math.cos(chip.turn) - localY * Math.sin(chip.turn),
      y: centreY + localX * Math.sin(chip.turn) + localY * Math.cos(chip.turn),
    }
  }
  for (let i = 0; i < count; i++) {
    const from = cornerAt(i)
    const to = cornerAt(i + 1)
    addVertex(vertices, chip.x, centreY, color, alpha)
    addVertex(vertices, from.x, from.y, color, alpha)
    addVertex(vertices, to.x, to.y, color, alpha)
  }
}

/**
 * Adds a chip, as drawChip in panel_paint.ts paints it: lit on its lower lip, shaded under its upper one, then bare
 * steel, rust or only an older coat where it is tiny; a rusted chip weeps rust down the paint.
 * @param vertices The marks' corners so far.
 * @param chip The chip.
 * @param colors The worn paint's colours.
 */
function addChip(vertices: number[], chip: Chip, colors: Record<keyof WearColors, Rgb>): void {
  addChipShape(vertices, chip, chip.size, 0.5, colors.light, 0.35)
  addChipShape(vertices, chip, chip.size, 0, colors.dark, 0.6)
  const shallow = chip.size < 1.5 && !chip.rusty
  const inner = Math.min(0.6, chip.size * 0.2)
  if (shallow) {
    addChipShape(vertices, chip, chip.size * 0.86, inner, colors.dark, 0.35)
  } else {
    addChipShape(vertices, chip, chip.size * 0.86, inner, chip.rusty ? colors.rust : colors.steel, 0.95)
  }
  if (chip.size > 1.8 && !chip.rusty) {
    addChipShape(vertices, chip, chip.size * 0.5, 0.3, colors.steel, 0.85)
  }
  if (chip.rusty && chip.weep > 0) {
    addStreak(vertices, {
      x: chip.x,
      y: chip.y + chip.size * 0.6,
      length: chip.weep,
      width: chip.size * 0.9,
      drift: 0,
      tone: 'rust',
      alpha: 0.35,
    }, colors.rust)
  }
}

/**
 * The points along a scratch, close enough on the picture that the straight segments between them follow its curve,
 * as traceScratch in panel_paint.ts traces it.
 * @param scratch The scratch.
 * @param ratio Device pixels per CSS pixel.
 * @param shift How far down to move it.
 */
function scratchPoints(scratch: Scratch, ratio: number, shift: number): {x: number,
  y: number}[] {
  const points: {x: number,
    y: number}[] = []
  if (scratch.shape === 'arc') {
    const sweep = scratch.end - scratch.start
    const segments = Math.max(2, Math.ceil(Math.abs(sweep) * scratch.radius * ratio / DEVICE_PIXELS_A_SEGMENT))
    for (let i = 0; i <= segments; i++) {
      const angle = scratch.start + sweep * i / segments
      points.push({
        x: scratch.x + Math.cos(angle) * scratch.radius,
        y: scratch.y + Math.sin(angle) * scratch.radius + shift,
      })
    }
  } else {
    const reach = Math.hypot(scratch.bendX - scratch.x1, scratch.bendY - scratch.y1) + Math.hypot(scratch.x2 - scratch.bendX, scratch.y2 - scratch.bendY)
    const segments = Math.max(2, Math.ceil(reach * ratio / DEVICE_PIXELS_A_SEGMENT))
    for (let i = 0; i <= segments; i++) {
      points.push({
        x: quadratic(scratch.x1, scratch.bendX, scratch.x2, i / segments),
        y: quadratic(scratch.y1, scratch.bendY, scratch.y2, i / segments) + shift,
      })
    }
  }
  return points
}

/**
 * Adds a line through points, of a width, with round ends: a strip of quads either side of it, and a fan at each end.
 * @param vertices The marks' corners so far.
 * @param points The points it runs through.
 * @param lineWidth Its width, in CSS pixels.
 * @param color Its colour.
 * @param alpha Its opacity.
 */
function addStroke(vertices: number[], points: {x: number,
  y: number}[], lineWidth: number, color: Rgb, alpha: number): void {
  const half = lineWidth / 2
  const normals = points.map((point, i) => {
    const before = points[Math.max(0, i - 1)] ?? point
    const after = points[Math.min(points.length - 1, i + 1)] ?? point
    const length = Math.hypot(after.x - before.x, after.y - before.y) || 1
    return {
      x: -(after.y - before.y) / length,
      y: (after.x - before.x) / length,
    }
  })
  for (let i = 0; i + 1 < points.length; i++) {
    const from = points[i]
    const to = points[i + 1]
    const fromNormal = normals[i]
    const toNormal = normals[i + 1]
    if (from === undefined || to === undefined || fromNormal === undefined || toNormal === undefined) {
      continue
    }
    addVertex(vertices, from.x + fromNormal.x * half, from.y + fromNormal.y * half, color, alpha)
    addVertex(vertices, from.x - fromNormal.x * half, from.y - fromNormal.y * half, color, alpha)
    addVertex(vertices, to.x + toNormal.x * half, to.y + toNormal.y * half, color, alpha)
    addVertex(vertices, from.x - fromNormal.x * half, from.y - fromNormal.y * half, color, alpha)
    addVertex(vertices, to.x - toNormal.x * half, to.y - toNormal.y * half, color, alpha)
    addVertex(vertices, to.x + toNormal.x * half, to.y + toNormal.y * half, color, alpha)
  }
  const ends = [
    {
      point: points[0],
      normal: normals[0],
      outward: -1,
    },
    {
      point: points[points.length - 1],
      normal: normals[normals.length - 1],
      outward: 1,
    },
  ]
  for (const end of ends) {
    if (end.point === undefined || end.normal === undefined) {
      continue
    }
    // Half a circle beyond the end, from one side of the line round to the other
    const start = Math.atan2(end.normal.y, end.normal.x)
    for (let i = 0; i < CAP_SEGMENTS; i++) {
      const from = start - end.outward * Math.PI * i / CAP_SEGMENTS
      const to = start - end.outward * Math.PI * (i + 1) / CAP_SEGMENTS
      addVertex(vertices, end.point.x, end.point.y, color, alpha)
      addVertex(vertices, end.point.x + Math.cos(from) * half, end.point.y + Math.sin(from) * half, color, alpha)
      addVertex(vertices, end.point.x + Math.cos(to) * half, end.point.y + Math.sin(to) * half, color, alpha)
    }
  }
}

/**
 * Adds a scratch, as drawScratch in panel_paint.ts paints it: its dark groove just above, then a bright line where the
 * paint is cut; a light one only scuffs the paint.
 * @param vertices The marks' corners so far.
 * @param scratch The scratch.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The worn paint's colours.
 */
function addScratch(vertices: number[], scratch: Scratch, ratio: number, colors: Record<keyof WearColors, Rgb>): void {
  addStroke(vertices, scratchPoints(scratch, ratio, -0.45), scratch.deep ? 0.8 : 0.6, colors.dark, scratch.deep ? 0.32 : 0.14)
  const line = scratchPoints(scratch, ratio, 0)
  if (scratch.deep) {
    addStroke(vertices, line, 0.7, colors.steel, 0.7)
  } else {
    addStroke(vertices, line, 0.6, colors.light, 0.22)
  }
}

/**
 * The corners of every mark of a panel's wear, in the order panel_paint.ts paints them: blooms, streaks, chips, then
 * scratches.
 * @param wear The panel's wear.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The worn paint's colours.
 */
function panelMarks(wear: PanelWear, ratio: number, colors: Record<keyof WearColors, Rgb>): Float32Array {
  const vertices: number[] = []
  for (const bloom of wear.blooms) {
    addBloom(vertices, bloom.x, bloom.y, bloom.radius, colors.rust, bloom.alpha)
  }
  const tones: Record<Streak['tone'], Rgb> = {
    rust: colors.rust,
    washed: colors.light,
    stain: colors.grime,
  }
  for (const streak of wear.streaks) {
    addStreak(vertices, streak, tones[streak.tone])
  }
  for (const chip of wear.chips) {
    addChip(vertices, chip, colors)
  }
  for (const scratch of wear.scratches) {
    addScratch(vertices, scratch, ratio, colors)
  }
  return new Float32Array(vertices)
}

/**
 * The marks' corners in a buffer of the graphics card's, laid out for the marks program.
 * @param gl The context.
 * @param vertices The corners.
 */
function marksArray(gl: WebGL2RenderingContext, vertices: Float32Array): {array: WebGLVertexArrayObject,
  buffer: WebGLBuffer} {
  const array = gl.createVertexArray()
  gl.bindVertexArray(array)
  const buffer = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
  const stride = FLOATS_A_VERTEX * 4
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0)
  gl.enableVertexAttribArray(1)
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 2 * 4)
  gl.enableVertexAttribArray(2)
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 6 * 4)
  gl.bindVertexArray(null)
  return {
    array: array,
    buffer: buffer,
  }
}

// ==== Pictures ====

/**
 * A panel's wear, ready to be drawn on the graphics card a piece at a time: grime, then the paint rubbed and worn
 * through, then rust and water streaks, chips and scratches; clear where the paint is untouched. Null without WebGL2,
 * or while its context is lost.
 * @param wear The panel's wear, as panelWear plans it.
 * @param width The panel's width, in CSS pixels.
 * @param height Its height.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The worn paint's colours.
 */
export function panelWearOnGl(wear: PanelWear, width: number, height: number, ratio: number, colors: WearColors): GlPicture | null {
  const shared = currentPainter()
  if (shared === null) {
    return null
  }
  const gl = shared.gl
  const rgb: Record<keyof WearColors, Rgb> = {
    panel: rgbOf(colors.panel),
    light: rgbOf(colors.light),
    dark: rgbOf(colors.dark),
    steel: rgbOf(colors.steel),
    rust: rgbOf(colors.rust),
    grime: rgbOf(colors.grime),
  }
  const field = wear.field
  const noise = latticeTexture(gl, field.noise)
  const detail = latticeTexture(gl, field.detail)
  // Each control's box in the first row, and its kind in the second
  const count = Math.max(1, field.controls.length)
  const boxes = new Float32Array(count * 4 * 2)
  field.controls.forEach((spot, i) => {
    boxes.set([
      spot.x,
      spot.y,
      spot.width,
      spot.height,
    ], i * 4)
    boxes[(count + i) * 4] = spot.kind === 'wheel' ? 0 : 1
  })
  const controls = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, controls)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, count, 2, 0, gl.RGBA, gl.FLOAT, boxes)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  const vertices = panelMarks(wear, ratio, rgb)
  const marks = marksArray(gl, vertices)
  const markCount = vertices.length / FLOATS_A_VERTEX

  /**
   * Points a panel program at the panel's lattices and controls.
   * @param program The program.
   * @param more Further samplers it reads, with their textures.
   */
  const usePanel = (program: Program, more: [string, WebGLTexture][] = []): void => {
    gl.useProgram(program.program)
    bindTextures(gl, program, [
      [
        'noiseLattice',
        noise,
      ],
      [
        'detailLattice',
        detail,
      ],
      [
        'controls',
        controls,
      ],
      ...more,
    ])
    gl.uniform1i(program.uniform('controlCount'), field.controls.length)
    gl.uniform2f(program.uniform('noiseOffset'), field.offsetX, field.offsetY)
    gl.uniform2f(program.uniform('panelSize'), width, height)
    gl.uniform1f(program.uniform('corner'), field.corner)
  }

  // The grime, worked out once for the whole panel, every GRIME_STEP CSS pixels
  const grimeWidth = Math.ceil(width / GRIME_STEP)
  const grimeHeight = Math.ceil(height / GRIME_STEP)
  const grime = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, grime)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, grimeWidth, grimeHeight)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  const grimeTarget = framebufferOn(gl, grime)
  gl.viewport(0, 0, grimeWidth, grimeHeight)
  gl.disable(gl.BLEND)
  usePanel(shared.panelGrime)
  gl.bindVertexArray(shared.empty)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.deleteFramebuffer(grimeTarget)

  return {
    paint: (area) => {
      if (currentPainter() !== shared) {
        return Promise.resolve(null)
      }
      const pixelWidth = Math.max(1, Math.round(area.width * ratio))
      const pixelHeight = Math.max(1, Math.round(area.height * ratio))
      const targets = targetsFor(shared, pixelWidth, pixelHeight)
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets.sampled)
      gl.viewport(0, 0, pixelWidth, pixelHeight)
      gl.disable(gl.BLEND)

      // The grime smoothed over, and the worn paint worked out at every pixel
      const fieldProgram = shared.panelField
      usePanel(fieldProgram, [
        [
          'grimeMap',
          grime,
        ],
      ])
      gl.uniform2f(fieldProgram.uniform('origin'), area.x, area.y)
      gl.uniform1f(fieldProgram.uniform('ratio'), ratio)
      gl.uniform3fv(fieldProgram.uniform('grimeColor'), rgb.grime)
      gl.uniform3fv(fieldProgram.uniform('paintColor'), rgb.panel)
      gl.uniform3fv(fieldProgram.uniform('lightColor'), rgb.light)
      gl.uniform3fv(fieldProgram.uniform('darkColor'), rgb.dark)
      gl.uniform3fv(fieldProgram.uniform('steelColor'), rgb.steel)
      gl.bindVertexArray(shared.empty)
      gl.drawArrays(gl.TRIANGLES, 0, 3)

      // The marks, laid over it
      const markProgram = shared.marks
      gl.useProgram(markProgram.program)
      gl.uniform2f(markProgram.uniform('origin'), area.x, area.y)
      gl.uniform1f(markProgram.uniform('ratio'), ratio)
      gl.uniform2f(markProgram.uniform('targetSize'), pixelWidth, pixelHeight)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      gl.bindVertexArray(marks.array)
      gl.drawArrays(gl.TRIANGLES, 0, markCount)

      resolve(gl, targets, pixelWidth, pixelHeight)
      return handOver(shared, targets, pixelWidth, pixelHeight)
    },
    free: () => {
      if (currentPainter() !== shared) {
        return
      }
      gl.deleteTexture(noise)
      gl.deleteTexture(detail)
      gl.deleteTexture(controls)
      gl.deleteTexture(grime)
      gl.deleteVertexArray(marks.array)
      gl.deleteBuffer(marks.buffer)
    },
  }
}

/**
 * The wrinkle tile, drawn on the graphics card at a pixel density: light where the paint catches the light, shade
 * where it doesn't, clear elsewhere. Null without WebGL2, or while its context is lost.
 * @param ratio Device pixels per CSS pixel.
 * @param light The colour of light on the paint.
 * @param dark The colour of shade on it.
 */
export function wrinkleTileOnGl(ratio: number, light: string, dark: string): Promise<GlPiece | null> {
  const shared = currentPainter()
  if (shared === null) {
    return Promise.resolve(null)
  }
  const gl = shared.gl
  const size = Math.max(16, Math.round(TEXTURE_TILE_SIZE * ratio))
  const lattices = wrinkleLattices()
  const textures: [string, WebGLTexture][] = [
    [
      'fine',
      latticeTexture(gl, lattices.fine),
    ],
    [
      'finer',
      latticeTexture(gl, lattices.finer),
    ],
    [
      'warpX',
      latticeTexture(gl, lattices.warpX),
    ],
    [
      'warpY',
      latticeTexture(gl, lattices.warpY),
    ],
    [
      'flake',
      latticeTexture(gl, lattices.flake),
    ],
  ]
  const targets = targetsFor(shared, size, size)
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets.resolved)
  gl.viewport(0, 0, size, size)
  gl.disable(gl.BLEND)
  const program = shared.wrinkle
  gl.useProgram(program.program)
  bindTextures(gl, program, textures)
  gl.uniform1f(program.uniform('size'), size)
  gl.uniform3fv(program.uniform('lightColor'), rgbOf(light))
  gl.uniform3fv(program.uniform('darkColor'), rgbOf(dark))
  gl.bindVertexArray(shared.empty)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const piece = handOver(shared, targets, size, size)
  for (const entry of textures) {
    gl.deleteTexture(entry[1])
  }
  return piece
}
