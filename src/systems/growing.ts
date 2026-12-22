import { defineSystem } from '../core/registry'
import { TRADES, announce, levelOf, stage } from '../core/world'

// Notices when someone has grown up, or become good at something.
defineSystem({
  id: 'growing',
  order: 42,
  tick(w) {
    if (w.time % 10) return
    for (const p of w.people) {
      const s = stage(p, w)
      if (s !== p.grown) {
        const first = !p.grown
        p.grown = s
        const text = { baby: '', child: `${p.name} can walk`, teen: `${p.name} is growing up`, adult: `${p.name} comes of age`, mature: `${p.name} is going gray`, elder: `${p.name} is an elder now` }[s]
        if (text && !first) announce(w, { text, kind: 'good', importance: 1, who: [p.id] })
      }
      for (const id in p.skills) {
        const now = levelOf(p.skills[id])
        const was = p.levels[id]
        if (now === was) continue
        p.levels[id] = now
        // Skills someone arrived with aren't news.
        if (was === undefined && now !== 0 && w.time - p.born > 14 * 1440) continue
        const trade = TRADES[id]
        if (!trade || now < 2) continue
        announce(w, now === 3
          ? { text: `${p.name} is a master ${trade}`, short: `Master ${trade} ${p.name}`, kind: 'good', importance: 2, who: [p.id] }
          : { text: `${p.name} is a good ${trade}`, short: `A good ${trade}`, kind: 'good', importance: 1, who: [p.id] })
      }
    }
  },
})
