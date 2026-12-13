/**
 * Works out and draws the wear on the graphics card with WebGL2, a piece at a time, handing each piece over as a
 * picture (an ImageBitmap) for the encoder pool's threads to read and turn into a PNG picture, so the page never waits
 * for the graphics card nor copies its pixels. The per-point fields (the wrinkle relief, the paint rubbed and worn
 * through, the grime) are worked out in fragment shaders from the same lattices and amounts as the wear modules; the
 * marks the wear modules plan (blooms, streaks, chips, scratches, a wall's seams and rivets) are drawn as triangles,
 * their edges smoothed by multisampling. A part's drawing is read on the graphics card: each pixel's material by its
 * colour, and its distance from the nearest edge by jump flooding. One context is shared by every painting. Without
 * WebGL2, or once its context is lost, nothing is painted, and the rooms keep their plain paint.
 */
import {colorChannels} from '@/components/displays/canvas_support'
import {COURSE_HEIGHT, GRIME_CELL, PLATE_WIDTH, SEAM_WASH, type LowGrime, type PlateWear, type Smear, type WallChip} from '@/components/rooms/bulkhead_wear'
import type {PieceArea} from '@/components/rooms/panel_paint'
import {EDGE_REACH, FINISH, RUB_REACH, seedOf, TEXTURE_TILE_SIZE, wrinkleLattices, type Chip, type Lattice, type PanelWear, type Scratch, type Streak} from '@/components/rooms/panel_wear'
import {MATERIALS, PART_FINISH, type Channels, type MaterialReading, type PartChip, type PartColors, type PartFinish, type Spot} from '@/components/rooms/part_wear'

const MOST_SAMPLES = 16 // the most samples a pixel's edges are smoothed with, where the graphics card offers them
const FLOATS_A_VERTEX = 10 // a mark's corner: its place (2), colour and opacity (4), and its radial fade (4)
const DEVICE_PIXELS_A_SEGMENT = 1.5 // a curve is cut into straight segments about this long on the picture
const STREAK_SEGMENTS = 16 // the bands a streak is cut into down its length
const CAP_SEGMENTS = 4 // the segments of a scratch's round end
const GRIME_STEP = 4 // CSS pixels between grime samples: grime is soft, so it is worked out coarse and smoothed, as panel_paint.ts does
const MOST_TOKENS = 48 // the most colour tokens a part's materials are read by
const NO_SEED = 65535 // marks a pixel no edge has reached yet, while edge distances are flooded
const WRINKLE_SHIFTS = 256 // CSS pixels of the wrinkle tile each part's own stretch of it can start at, as part_paint.ts shifted it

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

/** A wall's colours, as the tokens give them */
export interface WallColors {
  wall: string // the paint
  fresh: string // a fresher coat of it, lighter
  light: string // light catching the paint
  dark: string // shade, dirt and the seams
  steel: string // bare steel through the paint
  rust: string
  grime: string
}

/** A room's wall, as bulkhead_wear.ts plans it */
export interface GlWall {
  width: number // in CSS pixels
  height: number
  plates: PlateWear[] // every plate whose wear shows on the wall, in the order they are painted
  grime: LowGrime[] // the grime at the wall's foot, one sample every GRIME_CELL CSS pixels, row by row, from a sample beyond the wall's top left corner
  grimeColumns: number // samples across
  grimeRows: number // samples down
  colors: WallColors
}

/** A part's marks, as part_wear.ts places them */
export interface PartMarks {
  chips: PartChip[]
  scratches: Scratch[]
  spots: Spot[]
  streaks: Streak[]
}

/** A part, as drawn, with the marks placed on it */
export interface GlPart {
  drawing: HTMLCanvasElement // the part as drawn, at fieldRatio: its material and edges are read from it, pixel by pixel
  fieldRatio: number // device pixels per CSS pixel its wear is worked out at
  shape: HTMLCanvasElement // the part as drawn at the pictures' density: the wear is cut to its outline
  width: number // in CSS pixels
  height: number
  name: string // names the part: its noise and its stretch of the wrinkle follow from it
  reading: MaterialReading // how to read its materials where its colours say too little
  finish: PartFinish // how worn it is
  colors: PartColors
  rust: string // the rust's colour
  marks: PartMarks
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
  laid: Program // a picture laid over a box, once or repeated
  partEdges: Program // a part's edges, each its own nearest edge
  partFlood: Program // one step of flooding the nearest edge across a part
  partField: Program // a part's worn paint, grime and smudges
  mostSize: number // the largest texture side the graphics card takes
  targets: Targets | null // sized for the largest piece drawn so far
  wrinkles: Map<string, WebGLTexture> // the wrinkle tile, by pixel density and colours, for walls and parts
}

/** One step of drawing a piece */
type Pass = {
  kind: 'whole' // a program run over every pixel of the piece, laid as is
  draw: (area: PieceArea, pixelWidth: number, pixelHeight: number) => void // sets the program and its uniforms
} | {
  kind: 'marks' // marks drawn as triangles, over what is drawn so far
  array: WebGLVertexArrayObject
  count: number // their corners
} | {
  kind: 'laid' // a picture laid over a box, over what is drawn so far
  texture: WebGLTexture // premultiplied; set to repeat or not
  box: readonly [number, number, number, number] // the box: its left, top, width and height, in CSS pixels
  origin: readonly [number, number] // where the picture's top left corner falls, in CSS pixels
  cell: readonly [number, number] // how much of the page the picture covers, in CSS pixels
  opacity: number
  cut: boolean // keeps what is drawn only as far as the picture is opaque, as destination-in does, rather than laying it over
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

/** Places a box over the piece, two triangles */
const LAID_VERTEX = `#version 300 es
uniform vec4 box; // its left, top, width and height, in CSS pixels
uniform vec2 origin; // the piece's top left corner, in CSS pixels
uniform float ratio; // device pixels per CSS pixel
uniform vec2 targetSize; // the piece, in device pixels
out vec2 point;
const vec2 CORNERS[6] = vec2[6](vec2(0.0, 0.0), vec2(1.0, 0.0), vec2(0.0, 1.0), vec2(1.0, 0.0), vec2(1.0, 1.0), vec2(0.0, 1.0));
void main() {
  point = box.xy + CORNERS[gl_VertexID] * box.zw;
  vec2 device = (point - origin) * ratio;
  gl_Position = vec4(device / targetSize * 2.0 - 1.0, 0.0, 1.0);
}`

/** Lays a picture over the box, smoothed, at an opacity */
const LAID_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture; // premultiplied
uniform vec2 pictureOrigin; // where its top left corner falls, in CSS pixels
uniform vec2 pictureCell; // how much of the page it covers, in CSS pixels
uniform float opacity;
in vec2 point;
out vec4 color;
void main() {
  color = texture(picture, (point - pictureOrigin) / pictureCell) * opacity;
}`

/** How a part's materials are read from its drawing's colours, as part_wear.ts reads them */
const PART_COMMON = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;

uniform sampler2D drawing; // the part as drawn, not premultiplied
uniform vec3 tokenColors[${MOST_TOKENS}]; // each token's red, green and blue, from 0 to 255
uniform int tokenMaterials[${MOST_TOKENS}];
uniform int tokenCount;
uniform int forced; // the material every pixel is, or -1 to read it by colour
uniform int remap[${MATERIALS.length}]; // the material each material read is taken for

const float FARTHEST_COLOUR = 70.0;
const float EDGE_STEP = 0.09;
const uint NO_SEED = ${NO_SEED}u;
${MATERIALS.map((material, index) => `const int ${material.toUpperCase()} = ${index};`).join('\n')}

// Whether a pixel is drawn, its material, and its brightness from 0 to 1
void readPixel(ivec2 pixel, out bool opaque, out int material, out float brightness) {
  vec4 texel = texelFetch(drawing, pixel, 0);
  vec3 rgb = round(texel.rgb * 255.0);
  opaque = round(texel.a * 255.0) > 110.0;
  brightness = (0.3 * rgb.r + 0.59 * rgb.g + 0.11 * rgb.b) / 255.0;
  material = OTHER;
  if (!opaque) {
    return;
  }
  int read = OTHER;
  if (forced >= 0) {
    read = forced;
  } else {
    float nearest = FARTHEST_COLOUR * FARTHEST_COLOUR;
    for (int i = 0; i < ${MOST_TOKENS}; i++) {
      if (i >= tokenCount) {
        break;
      }
      vec3 apart = rgb - tokenColors[i];
      float distance = dot(apart, apart);
      if (distance < nearest) {
        nearest = distance;
        read = tokenMaterials[i];
      }
    }
  }
  material = remap[read];
}

// Whether a material makes edges where it meets another: ink and lamp light don't
bool edging(int material) {
  return material != INK && material != LIT;
}
`

/**
 * A part's edges, each pixel on one its own nearest edge: the part's outline, or a sharp meeting of two materials,
 * as edgeDistances in part_wear.ts finds them
 */
const PART_EDGES_FRAGMENT = `${PART_COMMON}
out uvec2 seed;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(drawing, 0);
  seed = uvec2(NO_SEED);
  bool opaque;
  int material;
  float brightness;
  readPixel(pixel, opaque, material, brightness);
  if (!opaque) {
    return;
  }
  bool edge = pixel.x == 0 || pixel.y == 0 || pixel.x == size.x - 1 || pixel.y == size.y - 1;
  ivec2 neighbours[4] = ivec2[4](ivec2(-1, 0), ivec2(1, 0), ivec2(0, -1), ivec2(0, 1));
  for (int i = 0; i < 4 && !edge; i++) {
    bool nextOpaque;
    int nextMaterial;
    float nextBrightness;
    readPixel(pixel + neighbours[i], nextOpaque, nextMaterial, nextBrightness);
    if (!nextOpaque) {
      edge = true;
    } else if (edging(material) && edging(nextMaterial) && nextMaterial != material) {
      edge = abs(nextBrightness - brightness) > EDGE_STEP;
    }
  }
  if (edge) {
    seed = uvec2(pixel);
  }
}`

/** One step of jump flooding: each pixel takes the nearest edge its neighbours a jump away have found */
const PART_FLOOD_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform usampler2D seeds;
uniform int jump;
out uvec2 seed;
const uint NO_SEED = ${NO_SEED}u;
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(seeds, 0);
  uvec2 best = uvec2(NO_SEED);
  float bestDistance = 1e30;
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 other = pixel + ivec2(dx, dy) * jump;
      if (other.x < 0 || other.y < 0 || other.x >= size.x || other.y >= size.y) {
        continue;
      }
      uvec2 found = texelFetch(seeds, other, 0).xy;
      if (found.x == NO_SEED) {
        continue;
      }
      float distance = length(vec2(found) - vec2(pixel));
      if (distance < bestDistance) {
        bestDistance = distance;
        best = found;
      }
    }
  }
  seed = best;
}`

/**
 * A part's worn paint, grime and smudges, each material worn its own way, over the panels' wrinkle where it is
 * painted, as partWearSteps in part_wear.ts works them out; premultiplied, clear where untouched
 */
const PART_FIELD_FRAGMENT = `${PART_COMMON}
uniform usampler2D seeds; // each pixel's nearest edge
uniform sampler2D wrinkle; // the wrinkle tile, premultiplied
uniform bool wrinkled; // whether the part's paint takes the wrinkle
uniform float wrinkleShift; // where the part's stretch of the tile starts, in CSS pixels
uniform float wrinkleOpacity;
uniform float ratio; // device pixels per CSS pixel of the drawing
uniform int seed; // the part's noise
uniform float edges;
uniform float scratches;
uniform float grimeAmount;
uniform float age;
uniform float smudges;
uniform vec3 lightColor; // each from 0 to 255
uniform vec3 darkColor;
uniform vec3 steelColor;
uniform vec3 grimeColor;
uniform vec3 bakeliteLightColor;
uniform vec3 ironLightColor;
uniform vec3 agedColor;
uniform vec3 engravingColor;
out vec4 color;

const float TILE = ${glFloat(TEXTURE_TILE_SIZE)};

vec3 laid;
float alpha;

float hashOf(int x, int y, int which) {
  uint mixed = uint(x) * 374761393u + uint(y) * 668265263u + uint(which) * 2147483647u;
  mixed = (mixed ^ (mixed >> 13u)) * 1274126177u;
  return float(mixed ^ (mixed >> 16u)) / 4294967296.0;
}

float valueNoise(float u, float v, int which) {
  float cellX = floor(u);
  float cellY = floor(v);
  float fx = u - cellX;
  float fy = v - cellY;
  float tx = fx * fx * (3.0 - 2.0 * fx);
  float ty = fy * fy * (3.0 - 2.0 * fy);
  int x = int(cellX);
  int y = int(cellY);
  float topLeft = hashOf(x, y, which);
  float topRight = hashOf(x + 1, y, which);
  float bottomLeft = hashOf(x, y + 1, which);
  float bottomRight = hashOf(x + 1, y + 1, which);
  float top = topLeft + (topRight - topLeft) * tx;
  return top + (bottomLeft + (bottomRight - bottomLeft) * tx - top) * ty;
}

float fbm(float x, float y, float frequency, int which) {
  float u = x * frequency;
  float v = y * frequency;
  return valueNoise(u, v, which) * 0.6 + valueNoise(u * 2.1, v * 2.1, which + 1) * 0.3 + valueNoise(u * 4.3, v * 4.3, which + 2) * 0.1;
}

void lay(vec3 over, float coverage) {
  if (coverage <= 0.002) {
    return;
  }
  float share = min(1.0, coverage);
  laid = over * share + laid * (1.0 - share);
  alpha = share + alpha * (1.0 - share);
}

void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(drawing, 0);
  bool opaque;
  int material;
  float brightness;
  readPixel(pixel, opaque, material, brightness);
  color = vec4(0.0);
  if (!opaque) {
    return;
  }
  float x = (float(pixel.x) + 0.5) / ratio;
  float y = (float(pixel.y) + 0.5) / ratio;
  float cssHeight = float(size.y) / ratio;
  float low = pow(y / cssHeight, 1.7);
  uvec2 nearest = texelFetch(seeds, pixel, 0).xy;
  float reach = nearest.x == NO_SEED ? 1e30 : length(vec2(nearest) - vec2(pixel)) / ratio;
  laid = vec3(0.0);
  alpha = 0.0;

  // Grime low on the part, in its edges, smeared by hands; less on glass and lit lenses
  float cloud = fbm(x, y, 0.035, seed);
  float smear = fbm(x, y * 0.3, 0.09, seed + 5);
  float grime = (0.08 + 0.55 * low * cloud + 0.5 * exp(-reach / 4.0) * smear + 0.25 * cloud * cloud * smear) * grimeAmount * 0.75;
  lay(grimeColor, min(0.6, material == GLASS || material == LIT ? grime * 0.55 : grime));

  // Rubbed at the edges as the panels are: the bottom most, the top edge hardly
  float edge = exp(-reach / (1.2 + 3.5 * edges));
  float patchy = clamp((fbm(x, y, 0.1, seed + 9) - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  float fine = valueNoise(x * 0.7, y * 0.7, seed + 13);
  float side = 1.0;
  if (y > cssHeight * 0.7) {
    side = 1.3;
  } else if (y <= reach + 0.5) {
    side = 0.55;
  }
  float worn = edge * edges * side * (0.08 + 1.5 * patchy * patchy * patchy) + (fine - 0.5) * 0.12 * edge;
  if (material == PAINT) {
    lay(lightColor, smoothstep(0.2, 0.45, worn) * 0.12);
    lay(darkColor, (smoothstep(0.43, 0.5, worn) - smoothstep(0.5, 0.53, worn)) * 0.4);
    lay(steelColor, smoothstep(0.5, 0.53, worn) * 0.95);
  } else if (material == BRASS) {
    lay(lightColor, smoothstep(0.2, 0.7, worn) * 0.3);
  } else if (material == BAKELITE) {
    lay(bakeliteLightColor, smoothstep(0.15, 0.55, worn) * 0.4);
    lay(bakeliteLightColor, scratches * smoothstep(0.82, 0.9, valueNoise(x * 0.9, y * 0.12, seed + 31)) * 0.3);
  } else if (material == DIAL) {
    float aged = age * (0.1 + 0.5 * exp(-reach / 9.0) * (0.4 + fbm(x, y, 0.05, seed + 41)) + 0.15 * low);
    lay(agedColor, min(0.55, aged * 0.7));
    float stain = fbm(x, y, 0.06, seed + 43);
    lay(agedColor, age * smoothstep(0.66, 0.7, stain) * 0.18 * (1.0 - smoothstep(0.7, 0.8, stain) * 0.5));
  } else if (material == PLATE) {
    lay(engravingColor, smoothstep(0.64, 0.7, worn) * 0.7);
    lay(lightColor, scratches * smoothstep(0.86, 0.92, valueNoise(x * 0.12, y * 0.9, seed + 51)) * 0.14);
  } else if (material == IRON) {
    lay(ironLightColor, smoothstep(0.2, 0.6, worn) * 0.45);
  } else if (material == GLASS) {
    float swirl = fbm(x + fbm(x, y, 0.05, seed + 91) * 30.0, y, 0.07, seed + 93);
    lay(lightColor, smudges * smoothstep(0.55, 0.85, swirl) * 0.13);
    lay(lightColor, smudges * smoothstep(0.93, 0.97, valueNoise(x * 1.7, y * 1.7, seed + 95)) * 0.35);
  }
  color = vec4(laid / 255.0, alpha);
  // The panels' wrinkle under it all, on the part's paint only
  if (wrinkled && material == PAINT) {
    vec4 ridges = texture(wrinkle, (vec2(x, y) + wrinkleShift) / TILE) * wrinkleOpacity;
    color += ridges * (1.0 - color.a);
  }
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
  if (typeof WebGL2RenderingContext === 'undefined') {
    return null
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
  const laid = compile(gl, LAID_VERTEX, LAID_FRAGMENT)
  const partEdges = compile(gl, WHOLE_VERTEX, PART_EDGES_FRAGMENT)
  const partFlood = compile(gl, WHOLE_VERTEX, PART_FLOOD_FRAGMENT)
  const partField = compile(gl, WHOLE_VERTEX, PART_FIELD_FRAGMENT)
  if (panelGrime === null || panelField === null || marks === null || wrinkle === null || laid === null || partEdges === null || partFlood === null || partField === null) {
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
    laid: laid,
    partEdges: partEdges,
    partFlood: partFlood,
    partField: partField,
    mostSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    targets: null,
    wrinkles: new Map(),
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
 * Whether the wear can be drawn now: false without WebGL2, and while the context is lost. Asked before any wear is
 * worked out, so a browser that can't draw it never does the work.
 */
export function wearDrawable(): boolean {
  return currentPainter() !== null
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
 * A texture holding a picture's premultiplied colours, smoothed where it is drawn larger or smaller, repeated or not.
 * @param gl The context.
 * @param width Pixels across.
 * @param height Pixels down.
 * @param pixels Its pixels, premultiplied, row by row from its top; none to draw into it.
 * @param repeat Whether it repeats beyond its edges, as a pattern does.
 */
function pictureTexture(gl: WebGL2RenderingContext, width: number, height: number, pixels: Uint8Array | null, repeat: boolean): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, width, height)
  if (pixels !== null) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  }
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  return texture
}

/**
 * A canvas's picture as a texture, not premultiplied, its top row first, read pixel by pixel or smoothed.
 * @param gl The context.
 * @param canvas The canvas.
 * @param smoothed Whether it is smoothed where it is drawn larger or smaller.
 */
function canvasTexture(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement, smoothed: boolean): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas)
  const filter = smoothed ? gl.LINEAR : gl.NEAREST
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  return texture
}

/**
 * A texture of edge places, two whole numbers a pixel, read pixel by pixel.
 * @param gl The context.
 * @param width Pixels across.
 * @param height Pixels down.
 */
function seedTexture(gl: WebGL2RenderingContext, width: number, height: number): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RG16UI, width, height)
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
 * Adds a bloom of rust round a rivet: a square faded out from the rivet, as a radial gradient from a little way out
 * to its radius.
 * @param vertices The marks' corners so far.
 * @param x The rivet's centre across.
 * @param y Its centre down.
 * @param radius The bloom's reach.
 * @param color Its colour.
 * @param alpha Its opacity at the rivet.
 * @param inner How far out the fade starts, in CSS pixels.
 */
function addBloom(vertices: number[], x: number, y: number, radius: number, color: Rgb, alpha: number, inner = 1): void {
  const fade = [
    x,
    y,
    inner,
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
 * @param round Whether its ends are round, rather than cut square at its first and last points.
 */
function addStroke(vertices: number[], points: {x: number,
  y: number}[], lineWidth: number, color: Rgb, alpha: number, round = true): void {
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
  if (!round) {
    return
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
 * Adds a box filled in one colour, its opacity running from its top to its foot.
 * @param vertices The marks' corners so far.
 * @param box Its left side, top, width and height, in CSS pixels.
 * @param color Its colour.
 * @param top Its opacity at its top.
 * @param foot Its opacity at its foot.
 */
function addBox(vertices: number[], box: readonly [number, number, number, number], color: Rgb, top: number, foot = top): void {
  const [
    left,
    upper,
    width,
    height,
  ] = box
  const right = left + width
  const lower = upper + height
  addVertex(vertices, left, upper, color, top)
  addVertex(vertices, right, upper, color, top)
  addVertex(vertices, left, lower, color, foot)
  addVertex(vertices, right, upper, color, top)
  addVertex(vertices, right, lower, color, foot)
  addVertex(vertices, left, lower, color, foot)
}

/**
 * The segments a circle's whole round is cut into, close enough on the picture that it looks round.
 * @param radius The circle's radius, in CSS pixels.
 * @param ratio Device pixels per CSS pixel.
 */
function roundSegments(radius: number, ratio: number): number {
  return Math.max(12, Math.ceil(Math.PI * 2 * radius * ratio / DEVICE_PIXELS_A_SEGMENT))
}

/**
 * Adds a filled circle, a fan from its centre.
 * @param vertices The marks' corners so far.
 * @param x Its centre across.
 * @param y Its centre down.
 * @param radius Its radius.
 * @param ratio Device pixels per CSS pixel.
 * @param color Its colour.
 * @param alpha Its opacity.
 */
function addDisc(vertices: number[], x: number, y: number, radius: number, ratio: number, color: Rgb, alpha: number): void {
  const segments = roundSegments(radius, ratio)
  for (let i = 0; i < segments; i++) {
    const from = Math.PI * 2 * i / segments
    const to = Math.PI * 2 * (i + 1) / segments
    addVertex(vertices, x, y, color, alpha)
    addVertex(vertices, x + Math.cos(from) * radius, y + Math.sin(from) * radius, color, alpha)
    addVertex(vertices, x + Math.cos(to) * radius, y + Math.sin(to) * radius, color, alpha)
  }
}

/**
 * The points along a circle's arc, close enough on the picture that the straight segments between them follow it.
 * @param x Its centre across.
 * @param y Its centre down.
 * @param radius Its radius.
 * @param start Its first angle, in radians.
 * @param end Its last angle.
 * @param ratio Device pixels per CSS pixel.
 */
function arcPoints(x: number, y: number, radius: number, start: number, end: number, ratio: number): {x: number,
  y: number}[] {
  const segments = Math.max(2, Math.ceil(roundSegments(radius, ratio) * Math.abs(end - start) / (Math.PI * 2)))
  const points: {x: number,
    y: number}[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = start + (end - start) * i / segments
    points.push({
      x: x + Math.cos(angle) * radius,
      y: y + Math.sin(angle) * radius,
    })
  }
  return points
}

/**
 * Adds a straight smear with round ends, as the bulkhead's drawSmear drew it.
 * @param vertices The marks' corners so far.
 * @param smear The smear.
 * @param color Its colour.
 */
function addSmear(vertices: number[], smear: Smear, color: Rgb): void {
  addStroke(vertices, [
    {
      x: smear.x1,
      y: smear.y1,
    },
    {
      x: smear.x2,
      y: smear.y2,
    },
  ], smear.width, color, smear.alpha)
}

/**
 * Adds a chip in a wall's dark paint, as the bulkhead's paintChip drew it: a faint lit lower lip, a dark hole, and dim
 * bare steel or rust in it; a rusted chip weeps rust down the wall.
 * @param vertices The marks' corners so far.
 * @param chip The chip.
 * @param colors The wall's colours.
 */
function addWallChip(vertices: number[], chip: WallChip, colors: Record<keyof WallColors, Rgb>): void {
  addChipShape(vertices, chip, chip.size, 0.6, colors.light, 0.1)
  addChipShape(vertices, chip, chip.size, 0, colors.dark, 0.6)
  addChipShape(vertices, chip, chip.size * 0.82, 0.3, chip.rusty ? colors.rust : colors.steel, chip.rusty ? 0.7 : 0.24)
  if (chip.rusty) {
    addStreak(vertices, {
      x: chip.x,
      y: chip.y + chip.size * 0.5,
      length: chip.weep,
      width: chip.size * 1.2,
      drift: chip.drift,
      tone: 'rust',
      alpha: 0.3,
    }, colors.rust)
  }
}

/**
 * The corners of a wall's marks drawn under its wrinkle: the paint, and each plate's own shade of it.
 * @param wall The wall.
 * @param colors The wall's colours.
 */
function wallBaseMarks(wall: GlWall, colors: Record<keyof WallColors, Rgb>): Float32Array {
  const vertices: number[] = []
  addBox(vertices, [
    0,
    0,
    wall.width,
    wall.height,
  ], colors.wall, 1)
  for (const wear of wall.plates) {
    const box = [
      wear.plate.x,
      wear.plate.y,
      PLATE_WIDTH,
      COURSE_HEIGHT,
    ] as const
    addBox(vertices, box, wear.shade.tone === 'fresh' ? colors.fresh : colors.dark, wear.shade.alpha)
    if (wear.warmth > 0) {
      addBox(vertices, box, colors.rust, wear.warmth)
    }
  }
  return new Float32Array(vertices)
}

/**
 * The corners of a wall's marks drawn over its wrinkle and the grime at its foot, layer by layer across every plate, as
 * bulkhead_paint.ts painted them: the grime in the seams, water streaks, scuffs, chips and rust, then the seams and
 * rivets over all.
 * @param wall The wall.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The wall's colours.
 */
function wallMarks(wall: GlWall, ratio: number, colors: Record<keyof WallColors, Rgb>): Float32Array {
  const vertices: number[] = []
  const plates = wall.plates
  for (const wear of plates) {
    for (const smear of wear.seamGrime) {
      addSmear(vertices, smear, colors.dark)
    }
    addBox(vertices, [
      wear.plate.x,
      wear.plate.y,
      PLATE_WIDTH,
      SEAM_WASH,
    ], colors.grime, wear.seamWash, 0)
  }
  const tones: Record<Streak['tone'], Rgb> = {
    rust: colors.rust,
    washed: colors.light,
    stain: colors.dark,
  }
  for (const wear of plates) {
    for (const streak of wear.streaks) {
      addStreak(vertices, streak, tones[streak.tone])
    }
  }
  for (const wear of plates) {
    for (const mark of wear.marks) {
      addSmear(vertices, mark, colors.dark)
    }
    for (const scratch of wear.scratches) {
      const line = scratchPoints(scratch, ratio, 0)
      if (scratch.deep) {
        addStroke(vertices, line, 1.6, colors.dark, 0.45)
        addStroke(vertices, line, 0.8, colors.steel, 0.32)
      } else {
        addStroke(vertices, line, 1, colors.light, 0.07)
      }
    }
  }
  for (const wear of plates) {
    for (const chip of wear.chips) {
      addWallChip(vertices, chip, colors)
    }
  }
  for (const wear of plates) {
    for (const bloom of wear.blooms) {
      addBloom(vertices, bloom.x, bloom.y, bloom.radius, colors.rust, bloom.alpha, 0)
    }
    for (const stretch of wear.seamRust) {
      addBox(vertices, [
        stretch.x,
        stretch.y - 1,
        stretch.length,
        2,
      ], colors.rust, 0.3)
    }
    for (const weep of wear.weeps) {
      addStreak(vertices, weep, colors.rust)
    }
  }
  for (const wear of plates) {
    // Each seam's two strokes laid where they cross only once, as one stroked path lays them
    const {
      x, y,
    } = wear.plate
    addBox(vertices, [
      x,
      y,
      PLATE_WIDTH,
      1.5,
    ], colors.dark, 0.42)
    addBox(vertices, [
      x,
      y + 1.5,
      1.5,
      COURSE_HEIGHT - 1.5,
    ], colors.dark, 0.42)
    addBox(vertices, [
      x,
      y + 1.75,
      PLATE_WIDTH,
      1,
    ], colors.light, 0.06)
    addBox(vertices, [
      x + 1.75,
      y,
      1,
      1.75,
    ], colors.light, 0.06)
    addBox(vertices, [
      x + 1.75,
      y + 2.75,
      1,
      COURSE_HEIGHT - 2.75,
    ], colors.light, 0.06)
  }
  for (const wear of plates) {
    for (const rivet of wear.rivets) {
      addDisc(vertices, rivet.x, rivet.y, 2.3, ratio, colors.dark, 0.45)
      addDisc(vertices, rivet.x - 0.5, rivet.y - 0.6, 0.9, ratio, colors.light, 0.13)
      if (rivet.rusted) {
        addDisc(vertices, rivet.x, rivet.y, 2.3, ratio, colors.rust, 0.55)
      } else if (rivet.rubbed) {
        addStroke(vertices, arcPoints(rivet.x, rivet.y, 1.7, Math.PI * 0.95, Math.PI * 1.75, ratio), 0.9, colors.steel, 0.4, false)
      }
    }
  }
  return new Float32Array(vertices)
}

/**
 * The corners of a part's marks, as part_paint.ts drew them: its chips, with what shows through each, then its
 * scratches, the spots on cream faces and cards, and the streaks running down.
 * @param marks The part's marks.
 * @param ratio Device pixels per CSS pixel.
 * @param colors The wear's colours.
 * @param rust The rust's colour.
 */
function partMarks(marks: PartMarks, ratio: number, colors: PartColors, rust: Rgb): Float32Array {
  const vertices: number[] = []
  /**
   * A colour's channels from 0 to 1.
   * @param channels Its red, green and blue, from 0 to 255.
   */
  const rgb = (channels: Channels): Rgb => [
    channels[0] / 255,
    channels[1] / 255,
    channels[2] / 255,
  ]
  const light = rgb(colors.light)
  const dark = rgb(colors.dark)
  const steel = rgb(colors.steel)
  const cores: Record<PartChip['core'], Rgb> = {
    steel: steel,
    rust: rust,
    core: rgb(colors.engraving),
    bakelite: rgb(colors.bakeliteLight),
  }
  for (const {
    chip,
    core,
  } of marks.chips) {
    addChipShape(vertices, chip, chip.size, 0.4, light, 0.3)
    addChipShape(vertices, chip, chip.size, 0, dark, 0.55)
    addChipShape(vertices, chip, chip.size * 0.85, Math.min(0.5, chip.size * 0.2), cores[core], 0.92)
    if (chip.rusty && chip.weep > 0) {
      addStreak(vertices, {
        x: chip.x,
        y: chip.y + chip.size * 0.6,
        length: chip.weep,
        width: chip.size * 0.9,
        drift: 0,
        tone: 'rust',
        alpha: 0.35,
      }, rust)
    }
  }
  for (const scratch of marks.scratches) {
    addStroke(vertices, scratchPoints(scratch, ratio, -0.4), 0.6, dark, scratch.deep ? 0.3 : 0.12)
    const line = scratchPoints(scratch, ratio, 0)
    if (scratch.deep) {
      addStroke(vertices, line, 0.6, steel, 0.65)
    } else {
      addStroke(vertices, line, 0.5, light, 0.2)
    }
  }
  for (const spot of marks.spots) {
    addBloom(vertices, spot.x, spot.y, spot.radius, rgb(colors.aged), 0.5, 0)
  }
  const tones: Record<Streak['tone'], Rgb> = {
    rust: rust,
    washed: light,
    stain: rgb(colors.grime),
  }
  for (const streak of marks.streaks) {
    addStreak(vertices, streak, tones[streak.tone])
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
 * Turns colours given as CSS into channels from 0 to 1.
 * @param colors The colours, by name.
 */
function rgbsOf<K extends string>(colors: Record<K, string>): Record<K, Rgb> {
  const channels = {} as Record<K, Rgb>
  for (const name of Object.keys(colors) as K[]) {
    channels[name] = rgbOf(colors[name])
  }
  return channels
}

/**
 * A colour's channels as CSS.
 * @param channels Its red, green and blue, from 0 to 255.
 */
function cssOf(channels: Channels): string {
  return `rgba(${channels[0]}, ${channels[1]}, ${channels[2]}, 1)`
}

/**
 * A picture drawn a piece at a time from its passes, each piece at once and handed over as a picture. Each piece is
 * cleared, then drawn pass by pass with its edges smoothed by multisampling; nothing is drawn once the context is lost.
 * @param shared The painter the passes were made on.
 * @param ratio Device pixels per CSS pixel.
 * @param passes What each piece is drawn with, in order.
 * @param free Lets the graphics card's copies of the picture's data go.
 */
function piecesOf(shared: Painter, ratio: number, passes: Pass[], free: () => void): GlPicture {
  const gl = shared.gl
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
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      for (const pass of passes) {
        if (pass.kind === 'whole') {
          gl.disable(gl.BLEND)
          pass.draw(area, pixelWidth, pixelHeight)
          gl.bindVertexArray(shared.empty)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        } else if (pass.kind === 'marks') {
          const program = shared.marks
          gl.useProgram(program.program)
          gl.uniform2f(program.uniform('origin'), area.x, area.y)
          gl.uniform1f(program.uniform('ratio'), ratio)
          gl.uniform2f(program.uniform('targetSize'), pixelWidth, pixelHeight)
          gl.enable(gl.BLEND)
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          gl.bindVertexArray(pass.array)
          gl.drawArrays(gl.TRIANGLES, 0, pass.count)
        } else {
          const program = shared.laid
          gl.useProgram(program.program)
          bindTextures(gl, program, [
            [
              'picture',
              pass.texture,
            ],
          ])
          gl.uniform4f(program.uniform('box'), ...pass.box)
          gl.uniform2f(program.uniform('origin'), area.x, area.y)
          gl.uniform1f(program.uniform('ratio'), ratio)
          gl.uniform2f(program.uniform('targetSize'), pixelWidth, pixelHeight)
          gl.uniform2f(program.uniform('pictureOrigin'), ...pass.origin)
          gl.uniform2f(program.uniform('pictureCell'), ...pass.cell)
          gl.uniform1f(program.uniform('opacity'), pass.opacity)
          gl.enable(gl.BLEND)
          if (pass.cut) {
            gl.blendFunc(gl.ZERO, gl.SRC_ALPHA)
          } else {
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          }
          gl.bindVertexArray(shared.empty)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
        }
      }
      resolve(gl, targets, pixelWidth, pixelHeight)
      return handOver(shared, targets, pixelWidth, pixelHeight)
    },
    free: () => {
      if (currentPainter() === shared) {
        free()
      }
    },
  }
}

/**
 * The marks as a pass, and what to let go of once the picture is done with them.
 * @param gl The context.
 * @param vertices The marks' corners.
 */
function marksPass(gl: WebGL2RenderingContext, vertices: Float32Array): {pass: Pass,
  free: () => void} {
  const marks = marksArray(gl, vertices)
  return {
    pass: {
      kind: 'marks',
      array: marks.array,
      count: vertices.length / FLOATS_A_VERTEX,
    },
    free: () => {
      gl.deleteVertexArray(marks.array)
      gl.deleteBuffer(marks.buffer)
    },
  }
}

/**
 * The wrinkle tile on the graphics card at a pixel density, repeating, drawn once and kept for the walls and parts.
 * @param shared The painter.
 * @param ratio Device pixels per CSS pixel.
 * @param light The colour of light on the paint.
 * @param dark The colour of shade on it.
 */
function wrinkleTexture(shared: Painter, ratio: number, light: string, dark: string): WebGLTexture {
  const key = [
    ratio,
    light,
    dark,
  ].join('|')
  const kept = shared.wrinkles.get(key)
  if (kept !== undefined) {
    return kept
  }
  const gl = shared.gl
  const size = Math.max(16, Math.round(TEXTURE_TILE_SIZE * ratio))
  const texture = pictureTexture(gl, size, size, null, true)
  const target = framebufferOn(gl, texture)
  drawWrinkle(shared, size, light, dark)
  gl.deleteFramebuffer(target)
  shared.wrinkles.set(key, texture)
  return texture
}

/**
 * Draws the wrinkle tile into the framebuffer bound, its top row first.
 * @param shared The painter.
 * @param size The tile's side, in device pixels.
 * @param light The colour of light on the paint.
 * @param dark The colour of shade on it.
 */
function drawWrinkle(shared: Painter, size: number, light: string, dark: string): void {
  const gl = shared.gl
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
  for (const entry of textures) {
    gl.deleteTexture(entry[1])
  }
}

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
  const rgb = rgbsOf(colors)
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
  const marks = marksPass(gl, panelMarks(wear, ratio, rgb))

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

  // The grime smoothed over, and the worn paint worked out at every pixel, then the marks laid over it
  const worn: Pass = {
    kind: 'whole',
    draw: (area) => {
      const program = shared.panelField
      usePanel(program, [
        [
          'grimeMap',
          grime,
        ],
      ])
      gl.uniform2f(program.uniform('origin'), area.x, area.y)
      gl.uniform1f(program.uniform('ratio'), ratio)
      gl.uniform3fv(program.uniform('grimeColor'), rgb.grime)
      gl.uniform3fv(program.uniform('paintColor'), rgb.panel)
      gl.uniform3fv(program.uniform('lightColor'), rgb.light)
      gl.uniform3fv(program.uniform('darkColor'), rgb.dark)
      gl.uniform3fv(program.uniform('steelColor'), rgb.steel)
    },
  }
  return piecesOf(shared, ratio, [
    worn,
    marks.pass,
  ], () => {
    gl.deleteTexture(noise)
    gl.deleteTexture(detail)
    gl.deleteTexture(controls)
    gl.deleteTexture(grime)
    marks.free()
  })
}

/**
 * A room's worn wall, ready to be drawn on the graphics card a piece at a time, as bulkhead_paint.ts painted it: the
 * paint and each plate's shade of it, the panels' wrinkle on each plate, the grime at the wall's foot, then the grime
 * in the seams, streaks, scuffs, chips and rust, and the seams and rivets over all. Null without WebGL2, or while its
 * context is lost.
 * @param wall The wall.
 * @param ratio Device pixels per CSS pixel.
 */
export function wallWearOnGl(wall: GlWall, ratio: number): GlPicture | null {
  const shared = currentPainter()
  if (shared === null) {
    return null
  }
  const gl = shared.gl
  const rgb = rgbsOf(wall.colors)
  const base = marksPass(gl, wallBaseMarks(wall, rgb))
  const over = marksPass(gl, wallMarks(wall, ratio, rgb))
  const tile = wrinkleTexture(shared, ratio, wall.colors.light, wall.colors.dark)
  const wrinkles: Pass[] = wall.plates.map((wear) => ({
    kind: 'laid',
    texture: tile,
    box: [
      wear.plate.x,
      wear.plate.y,
      PLATE_WIDTH,
      COURSE_HEIGHT,
    ],
    origin: [
      wear.wrinkle.x,
      wear.wrinkle.y,
    ],
    cell: [
      TEXTURE_TILE_SIZE,
      TEXTURE_TILE_SIZE,
    ],
    opacity: wear.wrinkle.alpha,
    cut: false,
  }))
  // Each layer of the grime at the wall's foot, worked out coarse and smoothed as it is laid on
  const layers: [keyof LowGrime, string][] = [
    [
      'dark',
      wall.colors.dark,
    ],
    [
      'grime',
      wall.colors.grime,
    ],
    [
      'rust',
      wall.colors.rust,
    ],
  ]
  const grimes = layers.map(([
    layer,
    color,
  ]) => {
    const [
      red,
      green,
      blue,
    ] = colorChannels(color)
    const pixels = new Uint8Array(wall.grimeColumns * wall.grimeRows * 4)
    wall.grime.forEach((sample, index) => {
      const alpha = Math.round(sample[layer] * 255)
      pixels[index * 4] = Math.round(red * alpha / 255)
      pixels[index * 4 + 1] = Math.round(green * alpha / 255)
      pixels[index * 4 + 2] = Math.round(blue * alpha / 255)
      pixels[index * 4 + 3] = alpha
    })
    return pictureTexture(gl, wall.grimeColumns, wall.grimeRows, pixels, false)
  })
  const grimePasses: Pass[] = grimes.map((texture) => ({
    kind: 'laid',
    texture: texture,
    box: [
      0,
      0,
      wall.width,
      wall.height,
    ],
    origin: [
      -GRIME_CELL,
      -GRIME_CELL,
    ],
    cell: [
      wall.grimeColumns * GRIME_CELL,
      wall.grimeRows * GRIME_CELL,
    ],
    opacity: 1,
    cut: false,
  }))
  return piecesOf(shared, ratio, [
    base.pass,
    ...wrinkles,
    ...grimePasses,
    over.pass,
  ], () => {
    base.free()
    over.free()
    for (const texture of grimes) {
      gl.deleteTexture(texture)
    }
  })
}

/**
 * Points the part programs at the part's drawing and at how its materials are read.
 * @param gl The context.
 * @param program The program.
 * @param part The part.
 */
function readingUniforms(gl: WebGL2RenderingContext, program: Program, part: GlPart): void {
  const tokens = part.colors.tokens.slice(0, MOST_TOKENS)
  gl.uniform3fv(program.uniform('tokenColors'), tokens.flatMap((token) => [...token.channels]))
  gl.uniform1iv(program.uniform('tokenMaterials'), tokens.map((token) => MATERIALS.indexOf(token.material)))
  gl.uniform1i(program.uniform('tokenCount'), tokens.length)
  gl.uniform1i(program.uniform('forced'), part.reading.forced === undefined ? -1 : MATERIALS.indexOf(part.reading.forced))
  gl.uniform1iv(program.uniform('remap'), MATERIALS.map((material) => MATERIALS.indexOf(part.reading.remap?.[material] ?? material)))
}

/**
 * Works a part's wear out at its drawing's every pixel, into a texture: each pixel's material read by its colour, its
 * distance from the nearest edge flooded across the part in jumps halving down to a pixel, then the worn paint, grime
 * and smudges, over the wrinkle on its paint.
 * @param shared The painter.
 * @param part The part.
 * @param ratio Device pixels per CSS pixel of the pictures, which the wrinkle is drawn at.
 * @param drawing The part's drawing as a texture.
 */
function partField(shared: Painter, part: GlPart, ratio: number, drawing: WebGLTexture): WebGLTexture {
  const gl = shared.gl
  const width = part.drawing.width
  const height = part.drawing.height
  // Drawn first, should it still be missing: it takes the context over while it is drawn
  const tile = wrinkleTexture(shared, ratio, cssOf(part.colors.light), cssOf(part.colors.dark))
  gl.disable(gl.BLEND)
  gl.viewport(0, 0, width, height)
  gl.bindVertexArray(shared.empty)

  // Each pixel on an edge its own nearest edge, then flooded
  const seeds = [
    seedTexture(gl, width, height),
    seedTexture(gl, width, height),
  ]
  const targets = seeds.map((texture) => framebufferOn(gl, texture))
  const edges = shared.partEdges
  gl.useProgram(edges.program)
  bindTextures(gl, edges, [
    [
      'drawing',
      drawing,
    ],
  ])
  readingUniforms(gl, edges, part)
  gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0] ?? null)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const jumps: number[] = []
  for (let jump = 2 ** Math.ceil(Math.log2(Math.max(width, height))) / 2; jump >= 1; jump /= 2) {
    jumps.push(jump)
  }
  // One more single step mends the few pixels the halving jumps miss
  jumps.push(1)
  const flood = shared.partFlood
  gl.useProgram(flood.program)
  let current = 0
  for (const jump of jumps) {
    const from = seeds[current]
    const to = targets[1 - current]
    if (from === undefined || to === undefined) {
      break
    }
    bindTextures(gl, flood, [
      [
        'seeds',
        from,
      ],
    ])
    gl.uniform1i(flood.uniform('jump'), jump)
    gl.bindFramebuffer(gl.FRAMEBUFFER, to)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    current = 1 - current
  }

  // The wear itself
  const worn = pictureTexture(gl, width, height, null, false)
  const wornTarget = framebufferOn(gl, worn)
  const program = shared.partField
  gl.useProgram(program.program)
  bindTextures(gl, program, [
    [
      'drawing',
      drawing,
    ],
    [
      'seeds',
      seeds[current] ?? drawing,
    ],
    [
      'wrinkle',
      tile,
    ],
  ])
  readingUniforms(gl, program, part)
  const {
    finish, colors,
  } = part
  gl.uniform1i(program.uniform('wrinkled'), PART_FINISH.relief > 0 ? 1 : 0)
  gl.uniform1f(program.uniform('wrinkleShift'), seedOf(part.name) % WRINKLE_SHIFTS)
  gl.uniform1f(program.uniform('wrinkleOpacity'), Math.min(1, PART_FINISH.relief / 0.6))
  gl.uniform1f(program.uniform('ratio'), part.fieldRatio)
  gl.uniform1i(program.uniform('seed'), seedOf(part.name) % 100000)
  gl.uniform1f(program.uniform('edges'), finish.edges)
  gl.uniform1f(program.uniform('scratches'), finish.scratches)
  gl.uniform1f(program.uniform('grimeAmount'), finish.grime)
  gl.uniform1f(program.uniform('age'), finish.age)
  gl.uniform1f(program.uniform('smudges'), finish.smudges)
  const channels: [string, Channels][] = [
    [
      'lightColor',
      colors.light,
    ],
    [
      'darkColor',
      colors.dark,
    ],
    [
      'steelColor',
      colors.steel,
    ],
    [
      'grimeColor',
      colors.grime,
    ],
    [
      'bakeliteLightColor',
      colors.bakeliteLight,
    ],
    [
      'ironLightColor',
      colors.ironLight,
    ],
    [
      'agedColor',
      colors.aged,
    ],
    [
      'engravingColor',
      colors.engraving,
    ],
  ]
  for (const [
    name,
    color,
  ] of channels) {
    gl.uniform3f(program.uniform(name), ...color)
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  gl.deleteFramebuffer(wornTarget)
  for (const target of targets) {
    gl.deleteFramebuffer(target)
  }
  for (const texture of seeds) {
    gl.deleteTexture(texture)
  }
  return worn
}

/**
 * A part's wear, ready to be drawn on the graphics card a piece at a time, as part_paint.ts painted it: the wrinkle
 * on its paint and its worn paint, grime and smudges, smoothed over the part, then its chips, scratches, spots and
 * streaks, all cut to the part's outline. Null without WebGL2, while its context is lost, or for a part larger than
 * the graphics card takes.
 * @param part The part.
 * @param ratio Device pixels per CSS pixel of the pictures.
 */
export function partWearOnGl(part: GlPart, ratio: number): GlPicture | null {
  const shared = currentPainter()
  const largest = Math.max(part.drawing.width, part.drawing.height, part.shape.width, part.shape.height)
  if (shared === null || largest > shared.mostSize) {
    return null
  }
  const gl = shared.gl
  const drawing = canvasTexture(gl, part.drawing, false)
  const shape = part.shape === part.drawing ? drawing : canvasTexture(gl, part.shape, true)
  const worn = partField(shared, part, ratio, drawing)
  const marks = marksPass(gl, partMarks(part.marks, ratio, part.colors, rgbOf(part.rust)))
  const whole = [
    0,
    0,
    part.width,
    part.height,
  ] as const
  return piecesOf(shared, ratio, [
    {
      kind: 'laid',
      texture: worn,
      box: whole,
      origin: [
        0,
        0,
      ],
      cell: [
        part.width,
        part.height,
      ],
      opacity: 1,
      cut: false,
    },
    marks.pass,
    // Only on the part itself
    {
      kind: 'laid',
      texture: shape,
      box: whole,
      origin: [
        0,
        0,
      ],
      cell: [
        part.width,
        part.height,
      ],
      opacity: 1,
      cut: true,
    },
  ], () => {
    gl.deleteTexture(drawing)
    if (shape !== drawing) {
      gl.deleteTexture(shape)
    }
    gl.deleteTexture(worn)
    marks.free()
  })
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
  const size = Math.max(16, Math.round(TEXTURE_TILE_SIZE * ratio))
  const targets = targetsFor(shared, size, size)
  shared.gl.bindFramebuffer(shared.gl.FRAMEBUFFER, targets.resolved)
  drawWrinkle(shared, size, light, dark)
  return handOver(shared, targets, size, size)
}
