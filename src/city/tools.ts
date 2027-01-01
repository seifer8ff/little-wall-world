import { pic } from './art'

type G = CanvasRenderingContext2D
const put = (g: G, col: string, x: number, y: number, w: number, h: number) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), w, h) }
/** A thin stick, or a line, from one point to another. Places are in pixels from the corner of whoever holds it. */
export function pole(g: G, X: number, Y: number, a: number, b: number, p: number, q: number, col = 'rgb(120,78,52)') {
  const n = Math.max(Math.abs(p - a), Math.abs(q - b))
  for (let k = 0; k <= n; k++) put(g, col, X + a + ((p - a) * k) / n, Y + b + ((q - b) * k) / n, 1, 1)
}
/** A rod with its line in the water, and a pail for what they catch. */
export function rod(g: G, X: number, Y: number) { pole(g, X, Y, 4, 8, -5, 1); pole(g, X, Y, -5, 1, -5, 12, 'rgba(255,255,255,.9)'); g.drawImage(pic('=pail'), X + 13, Y + 7, 9, 9) }
function broom(g: G, X: number, Y: number, beat: number) { const x = beat ? -4 : 1; pole(g, X, Y, 11, 3, x + 2, 13); put(g, 'rgb(214,168,92)', X + x, Y + 13, 6, 3) }
/** Down it goes, and out flies the water. */
function pail(g: G, X: number, Y: number, beat: number) {
  g.drawImage(pic('=pail'), X - 6, Y + (beat ? 2 : 8), 9, 9)
  if (beat) for (let k = 0; k < 5; k++) put(g, k % 2 ? 'rgb(190,222,246)' : 'rgb(249,245,239)', X - 9 - k * 3, Y + 3 + Math.abs(k - 1) * 2, 2, 2)
}
function stick(g: G, X: number, Y: number, beat: number) { pole(g, X, Y, 4, 9, -5, beat ? 11 : 8) }
function rope(g: G, X: number, Y: number, beat: number) { pole(g, X, Y, 13, 9, 20, beat ? 15 : 12, 'rgb(226,200,150)') }
/** What's in their hands at some kinds of work. */
export const TOOLS: Record<string, (g: G, X: number, Y: number, beat: number) => void> = { angle: rod, dust: broom, roof: broom, mop: broom, bail: pail, douse: pail, stoke: stick, cook: stick, haul: rope }
