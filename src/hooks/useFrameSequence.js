/**
 * Preload a scroll-scrub frame sequence.
 * Frames are kept as decoded <img> elements rather than ImageBitmaps: 600 bitmaps
 * would pin ~1 GB of pixels, while the browser may evict and re-decode images.
 * Priority frames load before unlock; the rest load on idle, coarse pass first.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { HERO_COARSE_STEP } from '../lib/heroFrames'

export const FRAME_SOURCES = {
  landscape: { path: '/frames-landscape', total: 600, pad: 4, ext: 'webp' },
  portrait: { path: '/frames-portrait', total: 600, pad: 4, ext: 'webp' },
}

export function frameUrl(source, index) {
  return `${source.path}/frame-${String(index).padStart(source.pad, '0')}.${source.ext}`
}

function scheduleIdle(cb, timeout = 120) {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(cb, { timeout })
    return () => cancelIdleCallback(id)
  }
  const id = setTimeout(() => cb({ timeRemaining: () => 16, didTimeout: true }), timeout)
  return () => clearTimeout(id)
}

function loadImage(src, highPriority) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    if ('fetchPriority' in img) img.fetchPriority = highPriority ? 'high' : 'low'
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') await img.decode()
      } catch {
        /* still drawable */
      }
      resolve(img)
    }
    img.onerror = () => reject(new Error(`Failed to load ${src}`))
    img.src = src
  })
}

export function isFrameDrawable(drawable) {
  return Boolean(
    drawable &&
      drawable.complete &&
      drawable.naturalWidth > 0 &&
      drawable.naturalHeight > 0,
  )
}

export function frameSize(drawable) {
  if (!drawable) return { w: 0, h: 0 }
  return { w: drawable.naturalWidth || 0, h: drawable.naturalHeight || 0 }
}

/**
 * Build priority + rest queues.
 * When `priorityFrames` is provided, those load before unlock.
 * Otherwise falls back to the first `priorityCount` frames (legacy).
 */
function loadOrder(total, { priorityFrames, priorityCount, coarseStep }) {
  const seen = new Set()
  const priority = []
  const pushPriority = (i) => {
    const n = Math.max(1, Math.min(total, Math.round(i)))
    if (seen.has(n)) return
    seen.add(n)
    priority.push(n)
  }

  if (Array.isArray(priorityFrames) && priorityFrames.length) {
    for (const i of priorityFrames) pushPriority(i)
  } else {
    for (let i = 1; i <= Math.min(priorityCount, total); i += 1) pushPriority(i)
  }

  const rest = []
  const pushRest = (i) => {
    if (!seen.has(i)) {
      seen.add(i)
      rest.push(i)
    }
  }
  for (let i = 1; i <= total; i += coarseStep) pushRest(i)
  pushRest(total)
  for (let i = 1; i <= total; i += 1) pushRest(i)
  return { priority, rest }
}

/**
 * @param {object} opts
 * @param {{ path: string, total: number, pad: number, ext: string }} opts.source
 * @param {number[]} [opts.priorityFrames] - exact indices that must load before ready
 * @param {number} [opts.priorityCount=60] - used only when priorityFrames is omitted
 * @param {number} [opts.batchSize=12] - background idle batch size
 * @param {number} [opts.coarseStep=8]
 * @param {boolean} [opts.enabled=true]
 */
export function useFrameSequence({
  source,
  priorityFrames,
  priorityCount = 60,
  batchSize = 12,
  coarseStep = HERO_COARSE_STEP,
  enabled = true,
}) {
  const total = source.total
  const framesRef = useRef(/** @type {(HTMLImageElement|null)[]} */ ([]))
  const [priorityReady, setPriorityReady] = useState(false)
  const [fullyLoaded, setFullyLoaded] = useState(false)
  const [priorityLoaded, setPriorityLoaded] = useState(0)
  const [priorityTotal, setPriorityTotal] = useState(0)

  const getExactFrame = useCallback((index1Based) => {
    const img = framesRef.current[Math.round(index1Based) - 1]
    return isFrameDrawable(img) ? img : null
  }, [])

  const getFrame = useCallback(
    (index1Based) => {
      const frames = framesRef.current
      const primary = Math.max(1, Math.min(total, Math.round(index1Based)))
      const direct = frames[primary - 1]
      if (isFrameDrawable(direct)) return direct

      for (let d = 1; d < total; d += 1) {
        const lo = frames[primary - d - 1]
        if (primary - d >= 1 && isFrameDrawable(lo)) return lo
        const hi = frames[primary + d - 1]
        if (primary + d <= total && isFrameDrawable(hi)) return hi
      }
      return null
    },
    [total],
  )

  // Stable key so array identity from the parent does not restart the load
  const priorityKey = Array.isArray(priorityFrames)
    ? priorityFrames.join(',')
    : `count:${priorityCount}`

  useEffect(() => {
    if (!enabled) return undefined

    let cancelled = false
    let cancelIdle = /** @type {null | (() => void)} */ (null)
    let progressTimer = 0
    framesRef.current = new Array(total).fill(null)
    setPriorityReady(false)
    setFullyLoaded(false)
    setPriorityLoaded(0)

    const frames = Array.isArray(priorityFrames) ? priorityFrames : undefined
    const { priority, rest } = loadOrder(total, {
      priorityFrames: frames,
      priorityCount,
      coarseStep,
    })
    setPriorityTotal(priority.length)

    const loadRange = (indices, highPriority, onOneDone) =>
      Promise.all(
        indices.map((idx) =>
          loadImage(frameUrl(source, idx), highPriority)
            .then((img) => {
              if (!cancelled) framesRef.current[idx - 1] = img
            })
            .catch(() => {
              /* neighbour frames cover a missing one */
            })
            .finally(() => {
              if (!cancelled) onOneDone?.()
            }),
        ),
      )

    let cursor = 0
    const pump = () => {
      if (cancelled) return
      if (cursor >= rest.length) {
        setFullyLoaded(true)
        return
      }
      cancelIdle = scheduleIdle(async () => {
        if (cancelled) return
        const batch = rest.slice(cursor, cursor + batchSize)
        cursor += batch.length
        await loadRange(batch, false)
        pump()
      }, 200)
    }

    ;(async () => {
      let done = 0
      let lastReported = 0
      const reportProgress = (force = false) => {
        if (cancelled) return
        if (!force && done - lastReported < 8 && done < priority.length) return
        lastReported = done
        setPriorityLoaded(done)
      }
      await loadRange(priority, true, () => {
        done += 1
        window.clearTimeout(progressTimer)
        progressTimer = window.setTimeout(() => reportProgress(true), 80)
        reportProgress(false)
      })
      window.clearTimeout(progressTimer)
      if (cancelled) return
      setPriorityLoaded(priority.length)
      setPriorityReady(true)
      pump()
    })()

    return () => {
      cancelled = true
      window.clearTimeout(progressTimer)
      if (cancelIdle) cancelIdle()
      framesRef.current = []
    }
    // priorityKey captures priorityFrames contents; source path/total drive reloads
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional stable key
  }, [enabled, source.path, source.pad, source.ext, total, priorityKey, priorityCount, batchSize, coarseStep])

  return {
    getFrame,
    getExactFrame,
    priorityReady,
    fullyLoaded,
    priorityLoaded,
    priorityTotal,
    total,
  }
}
