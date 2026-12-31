/**
 * A plan of the ground takes a while to work out, and is asked for all the
 * time, so the last few are kept. Some come out cramped. If `roomy` says a plan
 * has less than `enough`, a few others are tried, and the best of them is it.
 */
export function remembered<A extends unknown[], P>(key: (seed: number, ...on: A) => string, make: (seed: number, ...on: A) => P, roomy: (p: P) => number = () => 1, enough = 0, tries = 1): (seed: number, ...on: A) => P {
  const plans = new Map<string, P>()
  return (seed, ...on) => {
    const name = key(seed, ...on)
    const known = plans.get(name)
    if (known) return known
    let best = make(seed, ...on)
    for (let n = 1; n < tries && roomy(best) < enough; n++) { const other = make(seed + n * 7919, ...on); if (roomy(other) > roomy(best)) best = other }
    if (plans.size >= 40) plans.delete(plans.keys().next().value!)
    plans.set(name, best)
    return best
  }
}
