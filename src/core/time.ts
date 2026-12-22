// One tick of the simulation is one real minute.
export const HOUR = 60
export const DAY = 24 * HOUR
export const SEASON = 2 * DAY
export const YEAR = 4 * SEASON
export const hours = (n: number) => Math.round(n * HOUR)
export const days = (n: number) => Math.round(n * DAY)
export const years = (n: number) => Math.round(n * YEAR)

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]
