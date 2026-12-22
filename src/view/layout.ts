import { BAR_WIDTH } from '../core/font'
import { H, W } from '../core/world'

/** The valley as drawn, before any scaling. */
export const ART = { w: W * 16, h: H * 16 }
/** Wide screens show news on one line. Upright ones break it over two, so it can be bigger. */
export const LINE = { wide: BAR_WIDTH + 4, tall: 96 }

export interface Box { x: number; y: number; w: number; h: number }
export interface Layout {
  tall: boolean
  /** How many portraits there is room for. */
  count: number
  family: Box
  map: Box
  bar: Box
  /** One portrait's space, and its scale. 1 is a 116-pixel frame. */
  cell: { w: number; h: number; scale: number }
  /** Screen pixels for each pixel of map art, and of the news lettering. */
  zoom: number
  letter: number
  /** Scale of text on cards, and of the menu, which must stay big enough to tap. */
  unit: number
  menu: number
}

const FRAMES = 6
/** The least space a portrait needs, in the browser's own pixels, which are about the same size to the eye everywhere. */
const ROOM = { high: 98, wide: 112 }
const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))
/** Portraits are 16 pixels wide, so sevenths keep every pixel the same size. */
const crisp = (v: number) => (v > 3 / 7 ? Math.floor(v * 7 + 0.001) / 7 : v)
/** Uses whole pixels when they are within a hair of what was wanted. */
function whole(v: number) {
  const down = Math.floor(v + 0.001)
  const up = Math.ceil(v)
  return down > 0 && v / down < 1.03 ? down : up / v < 1.03 ? up : v
}
/** Fills the space, but always leaves a good part of the valley in view. */
function cover(w: number, h: number) {
  const across = w / ART.w
  const down = h / ART.h
  return whole(Math.min(Math.max(across, down), Math.min(across, down) * (across < down ? 2 : 1.3)))
}

/** Arranges the screen. Sizes are real screen pixels, and `ratio` is how many make one of the browser's. */
export function arrange(w: number, h: number, ratio: number): Layout {
  return h > w ? upright(w, h, ratio) : sideways(w, h, ratio)
}

function sideways(w: number, h: number, ratio: number): Layout {
  const count = clamp(Math.floor(h / ratio / ROOM.high), 1, FRAMES)
  const high = h / count
  const scale = crisp(Math.min(high / 133, (w * 0.22) / 160))
  const side = Math.round(160 * scale)
  const lettering = (space: number) => {
    const v = Math.min(space / LINE.wide, (h * 0.14) / 13)
    return v >= 2 ? Math.floor(v + 0.001) : v
  }
  let letter = lettering(w - side)
  const line = Math.round(letter * 13 + 5 * scale)
  const zoom = cover(w - side, h - line)
  const wide = Math.min(w - side, Math.round(ART.w * zoom))
  const tall = Math.min(h - line, Math.round(ART.h * zoom))
  letter = Math.min(letter, lettering(wide))
  const x = Math.floor((w - side - wide) / 2)
  const y = Math.floor((h - tall - line) / 2)
  const unit = Math.min(w / 1280, h / 800)
  return {
    tall: false, count, zoom, letter, unit, menu: Math.max(unit, ratio * 0.75),
    family: { x, y: 0, w: side, h },
    map: { x: x + side, y, w: wide, h: tall },
    bar: { x: x + side, y: y + tall, w: wide, h: line },
    cell: { w: side, h: high, scale },
  }
}

function upright(w: number, h: number, ratio: number): Layout {
  const count = clamp(Math.floor(w / ratio / ROOM.wide), 1, 4)
  const across = w / count
  const scale = crisp(Math.min(across / 160, (h * 0.2) / 133))
  const row = Math.round(140 * scale)
  const v = Math.min(w / LINE.tall, (h * 0.17) / 22)
  const letter = v >= 2 ? Math.floor(v) : v
  const line = Math.round(letter * 22 + 4)
  const zoom = cover(w, h - row - line)
  const tall = Math.min(h - row - line, Math.round(ART.h * zoom))
  // Anything left over goes between the parts, and above and below them.
  const gap = Math.floor((h - row - line - tall) / 4)
  const unit = Math.min(w / 640, h / 1024)
  return {
    tall: true, count, zoom, letter, unit, menu: Math.max(unit, ratio * 0.75),
    family: { x: 0, y: gap, w, h: row },
    map: { x: 0, y: gap * 2 + row, w, h: tall },
    bar: { x: 0, y: gap * 3 + row + tall, w, h: line },
    cell: { w: across, h: row, scale },
  }
}
