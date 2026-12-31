/** What each piece of work is called, so that whoever decides on it, whoever does it and whoever draws it all mean the same one. */
export const houseKey = (plot: number, since: number) => `h${plot}:${since}`
/** An old house taken down for the golden city. */
export const downKey = (plot: number) => `down${plot}`
export const patchKey = (plot: number, again: number) => `p${plot}:${again}`
/** Planks over a canal. */
export const spanKey = (i: number) => `b${i}`
export const roadKey = (n: number, k: number) => `r${n}:${k}`
export const laneKey = (i: number) => `l${i}`
export const fieldKey = (farm: number, k: number) => `f${farm}:${k}`
/** Rubble taken away from a tile. */
export const clearKey = (i: number) => `x${i}`
/** Grain cut on a tile, when it was ripe at that hour. */
export const reapKey = (i: number, hour: number) => `m${i}@${hour}`
export const graveKey = (n: number) => `y${n}`
/** Sand cleared off a tile, at that hour. */
export const digKey = (i: number, hour: number) => `d${i}@${hour}`
export const fenceKey = (n: number, k: number) => `e${n}:${k}`
export const palmKey = (n: number, k: number) => `e${n}p${k}`
export const rescueKey = (hour: number, k: number) => `u${hour}:${k}`
export const canalKey = (n: number, k: number) => `c${n}:${k}`
/** A house or palace of the golden city. */
export const raiseKey = (n: number) => `g${n}`
/** Golden ground torn up in this hour, and laid again. */
export const tornKey = (i: number, hour: number) => `torn${i}:${hour}`
export const relayKey = (i: number, hour: number) => `relay${i}:${hour}`
