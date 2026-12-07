/**
 * Story beat stop frames shared by the hero tween and the frame preloader.
 * The loader must finish the first beat (and key later stops) before unlock.
 */

export const MOBILE_STOPS = [1, 106, 175, 263, 350, 430, 600]
export const DESKTOP_STOPS = [1, 160, 425, 550, 600]

/** Coarse spacing for frames beyond the first beat before the loader dismisses. */
export const HERO_COARSE_STEP = 8

/**
 * Priority frame indices that must load before the hero is interactive.
 * Dense through the first beat, every stop frame, then a coarse grid for later beats.
 */
export function buildHeroPriorityFrames(stops, total = 600, coarseStep = HERO_COARSE_STEP) {
  const capped = stops.map((f) => Math.min(f, total))
  const firstBeatEnd = capped[1] ?? capped[0] ?? 1
  const seen = new Set()
  const out = []

  const push = (i) => {
    const n = Math.max(1, Math.min(total, Math.round(i)))
    if (seen.has(n)) return
    seen.add(n)
    out.push(n)
  }

  for (let i = 1; i <= firstBeatEnd; i += 1) push(i)
  for (const stop of capped) push(stop)
  for (let i = 1; i <= total; i += coarseStep) push(i)
  push(total)

  return out
}
