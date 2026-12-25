import animated from '../../art/animated.png'
import characters from '../../art/characters.png'
import tileset from '../../art/tileset.png'

export type Pic = HTMLCanvasElement

/** The pack's colors, one letter each, and three grays of our own (a, h, g) for smoke and ash. */
export const COLOR: Record<string, [number, number, number]> = {
  '.': [4, 3, 3], W: [249, 245, 239], R: [161, 61, 59], b: [71, 65, 107], B: [138, 143, 196], r: [78, 40, 46],
  Z: [174, 214, 74], z: [84, 112, 40], i: [172, 180, 218], I: [226, 230, 246],
  n: [164, 126, 70], N: [224, 184, 116], O: [216, 128, 56], G: [108, 140, 80], k: [28, 22, 24], a: [50, 46, 52], h: [84, 79, 86], g: [132, 126, 131], Y: [227, 210, 69], S: [240, 212, 114],
}
export const css = (c: string) => `rgb(${COLOR[c].join(',')})`
const letter = new Map(Object.entries(COLOR).map(([k, v]) => [v.join(), k]))

/** Our own additions, drawn in the pack's colors. H is hair, C is clothing, D is a second cloth color. */
export const DRAWN: Record<string, string> = {
  boy: '................ ................ ................ .....HHHHHH..... ....HHHHHHHH.... ...HHHHHHHHHH... ...HSHHHHHHSH... ...HSSHHSSSSH... ...SS..SS..SS... ..SSSWSSSSWSSS.. ...SSSSOOSSSS... ....SSSSSSSS.... ....kSSWWSSk.... ....CkSSSSkC.... ...CCCkkkkCCC... ...CCCCCCCCCC...',
  girl: '................ ................ ................ .....HHHHHH..... ...HHHHHHHHHH... ..HHHHHHHHHHHH.. ..HHSHHHHHHSHH.. ..HSSSSSSSSSSH.. ..HSS..SS..SSH.. ..HSSWSSSSWSSH.. ..HOSSSOOSSSOH.. ..HHSSSSSSSSHH.. ..HHkSSWWSSkHH.. ..HHCkSSSSkCHH.. ...HCCkkkkCCH... ...CCCCCCCCCC...',
  teenBoy: '................ .....HHHHHH..... ....HHHHHHHH.... ...HHHHHHHHHH... ...HSHHHHHHSH... ...HSSHHSSSSH... ...SS..SS..SS... ..SSSWSSSSWSSS.. ...SSSSOOSSSS... ....SSSSSSSS.... ....kSSWWSSk.... ....CkSSSSkC.... ...CCCkkkkCCC... ...CCCCCCCCCC... ..CCCCCCCCCCCC.. .CCCCCCCCCCCCCC.',
  teenGirl: '................ .....HHHHHH..... ...HHHHHHHHHH... ..HHHHHHHHHHHH.. ..HHSHHHHHHSHH.. ..HSSSSSSSSSSH.. ..HSS..SS..SSH.. ..HSSWSSSSWSSH.. ..HOSSSOOSSSOH.. ..HHSSSSSSSSHH.. ..HHkSSWWSSkHH.. ..HHCkSSSSkCHH.. ...HCCkkkkCCH... ...CCCCCCCCCC... ..CCCCCCCCCCCC.. .CCCCCCCCCCCCCC.',
  baby: '................ ................ ................ ................ .....CCCCCC..... ....CCCCCCCC.... ...CCSSSSSSCC... ...CSSHHSSSSC... ...CSSSSSSSSC... ...CS.SSSS.SC... ...COSSSSSSOC... ...CCSSRRSSCC... ....CCSSSSCC.... ....DCCCCCCD.... ...DCDCCCCDCD... ...CDCCDDCCDC...',
  woman: '.....HHHHHH..... ...HHHHHHHHHH... ..HHHHHHHHHHHH.. .HHHHHHHHHHHHHH. .HHHSSHHHHSSHHH. .HHSSSSSSSSSSHH. .HHSSSSSSSSSSHH. .HHSSSSSSSSSSHH. .HSS...SS...SSH. .HSSSWSSSSWSSSH. .HHOSSSOOSSSOHH. .HHSSSSSSSSSSHH. .HHkSSSRRSSSkHH. .HHCkSSSSSSkCHH. CHHCCkkkkkkCCHHC CCHCCCCCCCCCCHCC',
  moon: '................ ................ ......SSSS...... ....SSSS........ ...SSSS......... ...SSS.......... ..SSSS.......... ..SSSS.......... ..SSSS.......... ..SSSSS......... ...SSSSS....S... ...SSSSSSSSSS... ....SSSSSSSS.... ......SSSS...... ................ ................',
  fish: '................ ................ ................ ................ .....BBBBB...... B...BBBBBBBB.... BB.BBBbBBBBBB... .BBBBbBBBBB.BB.. .BBBBbBBBBBBBB.. BB.BBBbBBBBBB... B...BBBBBBBB.... .....BBBBB...... ................ ................ ................ ................',
  book: '................ ................ ................ ..WWWWW.WWWWWW.. ..WbbbWWWbbbbW.. ..WWWWWWWWWWWW.. ..WbbbbWWbbbWW.. ..WWWWWWWWWWWW.. ..WbbbWWWbbbbW.. ..WWWWWWWWWWWW.. ..WWWWWWWWWWWW.. ..RRRRRRRRRRRR.. ................ ................ ................ ................',
  ash0: 'hhaaahhhhaaaaahh haaahhhhhhhaahhh aaahhghhhhhhhhha aahhhhhhhhhhhaaa ahhhhhhhghhhaaaa hhhhhhhhhhhaaahh hhhhhhhhhhaaahhh hhghhhhhaaaahhhh hhhhhhaaaahhhhgh hhhhaaaahhhhhhhh hhaaaahhhhhhhhhh aaaahhhhhghhhhha aahhhhhhhhhhhaaa ahhhghhhhhhhaaaa hhhhhhhhhhaaaahh hhhhhhhhaaaahhhh',
  ash1: 'aahhhhhhhhaaaaaa ahhhhghhhhhaaaah hhhhhhhhhhhhhhhh hhhhhhhhhhhhhghh aahhhhhhhhhhhhhh aaaahhhhhhhhhhaa haaaaahhhhhhaaaa hhhaaaaahhaaaahh hghhhaaaaaaahhhh hhhhhhaaaahhhhhh hhhhhhhhhhhhhhhh hhhhhhhhhhghhhhh ahhhghhhhhhhhhaa aahhhhhhhhhhaaaa aaahhhhhhhhaaaaa aaahhhhhhhaaaaaa',
  bedroll: '................ ................ ................ ................ ................ ................ ................ ................ .HHH............ HHSSCCCCCCCCC... HSSSCCDCCDCCDC.. HSSSCCCDCCDCCC.. HHSSCCCCCCCCC... .rrrrrrrrrrrr... ................ ................',
  hammer: '................ ................ ....BBBBBBBB.... ...BBBBBBBBBB... ...BBBBBBBBBB... ....bbbObbbb.... .......OO....... .......OO....... .......OO....... .......OO....... .......OO....... .......OO....... .......OO....... .......rr....... ................ ................',
  heart: '................ ................ ................ ...RRR..RRR..... ..RRRRRRRRRRR... ..ROORRRRRRRR... ..RORRRRRRRRR... ..RRRRRRRRRRR... ...RRRRRRRRR.... ....RRRRRRR..... .....RRRRR...... ......RRR....... .......R........ ................ ................ ................',
  basket: '................ ................ ................ .....OOOOOO..... ....OO....OO.... ....O......O.... ...RRbRRbRRbR... ..OOOOOOOOOOOO.. ..OrOOrOOrOOrO.. ..OOOOOOOOOOOO.. ...OrOOrOOrOO... ...OOOOOOOOOO... ....rrrrrrrr.... ................ ................ ................',
  sack: '................ ................ ......NN........ .....SNNN....... ......rr........ .....NNNn....... ....NSNNNn...... ...NSNNNNNn..... ...NNNNNNNnn.... ..NSNNNNNNNn.... ..NNNNNNNNnn.... ..NNNNNNNnnn.... ..nNNNNNnnnn.... ...nnnnnnnn..... ................ ................',
  crate: '................ ................ ................ .....YY.YY...... ...YYSYYSYYY.... ..YSYYYYYSYYY... ..OOOOOOOOOOO... ..OrOOrOOrOOO... ..OOOOOOOOOOO... ..rOOrOOrOOrO... ..OOOOOOOOOOO... ...OrOOrOOrO.... ...OOOOOOOOO.... ....rrrrrrr..... ................ ................',
  empty: '................ ................ ................ ................ ................ ................ ..OOOOOOOOOOO... ..OkkkkkkkkkO... ..OrkkkkkkkrO... ..rOOrOOrOOrO... ..OOOOOOOOOOO... ...OrOOrOOrO.... ...OOOOOOOOO.... ....rrrrrrr..... ................ ................',
  tool: '................ ................ ................ ................ ................ .bb............. .bBb............ .bBBb.OO........ .bBb.OOOOOOOO... .bb....rrrrrr... ................ ................ ................ ................ ................ ................',
  cup: '................ ................ ................ ...WWWWWWWW..... ...YYYYYYYYOOO.. ...OYYYYYYO..O.. ...OYYYYYYO..O.. ...OOYYYYOO..O.. ...OOOOOOOOOO... ...OOOOOOOO..... ....OOOOOO...... .....rrrr....... ................ ................ ................ ................',
  star: '................ .......YY....... .......YY....... ......YYYY...... ......YYYY...... .YYYYYYYYYYYYYY. ..YYYYYYYYYYYY.. ....YYYYYYYY.... ....YYYYYYYY.... ....YYYYYYYY.... ...YYYY..YYYY... ...YYY....YYY... ...Y........Y... ................ ................ ................',
  boot: '................ ................ ....OOOOO....... ....OOOOO....... ....ROOOO....... ....ROOOO....... ....ROOOO....... ....ROOOO....... ....ROOOOOO..... ....ROOOOOOOO... ....RROOOOOOOO.. ....rrrrrrrrrr.. ....rr...rrrrr.. ................ ................ ................',
  seedling: '................ ................ ................ ................ ................ ................ ................ ....G......G.... .....G.G..G..... ......G....G.G.. ...........G.... ................ ..G......G...... ...G.G....G.G... ....G......G.... ................',
  bird0: '................ ................ ................ ................ ................ ................ ..W.......W..... ...WW...WW...... ....WWWWW....... .....BWB........ ......B......... ................ ................ ................ ................ ................',
  bird1: '................ ................ ................ ................ ................ ................ ................ .....WWW........ ...WWWWWWW...... ..WW.BWB.WW..... ......B......... ................ ................ ................ ................ ................',
  perch0: '................ ................ ................ ................ ................ ................ ................ ................ ................ .....WW......... ....OWWB........ ......WBBB...... ......BBB....... .......O........ ................ ................',
  perch1: '................ ................ ................ ................ ................ ................ ................ ................ ................ ................ ........B....... ......WBBB...... .....WWBB....... ....OWWO........ ................ ................',
}

export function canvas(w: number, h: number): [Pic, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  return [c, g]
}

const sheets: Record<string, Pic> = {}
export async function loadArt() {
  await Promise.all(
    Object.entries({ T: tileset, C: characters, A: animated }).map(async ([id, url]) => {
      const img = new Image()
      img.src = url
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d', { willReadFrequently: true })!
      g.drawImage(img, 0, 0)
      sheets[id] = c
    }),
  )
}

export type Grid = string[][]
/** Reads one 16x16 tile as color letters, so it can be recolored or edited. */
export function readTile(sheet: string, col: number, row: number): Grid {
  const d = sheets[sheet].getContext('2d')!.getImageData(col * 16, row * 16, 16, 16).data
  return Array.from({ length: 16 }, (_, y) =>
    Array.from({ length: 16 }, (_, x) => {
      const o = (y * 16 + x) * 4
      return letter.get(`${d[o]},${d[o + 1]},${d[o + 2]}`) ?? '.'
    }),
  )
}
export const readDrawn = (name: string): Grid => DRAWN[name].split(' ').map((r) => r.split(''))

/** Paints color letters. The background letter stays clear unless `solid`. */
export function paint(grid: Grid, solid = false): Pic {
  const [c, g] = canvas(16, 16)
  const img = g.createImageData(16, 16)
  grid.forEach((row, y) => row.forEach((k, x) => {
    if (k === '.' && !solid) return
    img.data.set([...(COLOR[k] ?? COLOR.W), 255], (y * 16 + x) * 4)
  }))
  g.putImageData(img, 0, 0)
  return c
}
export const recolor = (grid: Grid, map: Record<string, string>): Grid => grid.map((r) => r.map((k) => map[k] ?? k))

const cache = new Map<string, Pic>()
/**
 * A picture by short name: 'T7,30' is the tileset at column 7, row 30, and
 * 'A0,2@OY' is the animated sheet with orange painted yellow. Pairs and maps can be chained. '=fish' is one of ours.
 */
export function pic(name: string): Pic {
  let p = cache.get(name)
  if (!p) {
    const [base, ...maps] = name.split('@')
    let grid = base[0] === '=' ? readDrawn(base.slice(1)) : readTile(base[0], ...(base.slice(1).split(',').map(Number) as [number, number]))
    for (const m of maps) grid = recolor(grid, Object.fromEntries((m.match(/../g) ?? []).map((k) => [k[0], k[1]])))
    p = paint(grid)
    cache.set(name, p)
  }
  return p
}

export const ICONS: Record<string, string> = {
  moon: '=moon', home: 'T1,3', wheat: 'A0,2@OY', sprout: 'A0,1', log: 'T8,28', fish: '=fish',
  hammer: '=hammer', heart: '=heart', basket: '=basket', cup: '=cup',
  book: '=book', cross: 'T3,2', star: '=star', fire: 'A0,18', boot: '=boot', away: 'A0,22',
}
