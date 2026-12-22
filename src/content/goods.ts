/** Anything the family can own. Goods with `food` can be eaten; `spoils` is the share lost per real day. */
export const GOODS: Record<string, { food?: number; fuel?: number; spoils?: number }> = {
  grain: { food: 1, spoils: 0.03 },
  fish: { food: 1, spoils: 0.2 },
  berries: { food: 1, spoils: 0.25 },
  wood: { fuel: 1 },
}
