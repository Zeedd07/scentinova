/**
 * Editorial hero: canvas frame sequence drawn by a single RAF loop.
 * Each scroll / swipe plays one story beat between the stops below; the last beat hands straight off to the collection.
 * The frame set (landscape / portrait) is chosen by the parent.
 */
import { useEffect, useId, useRef, useState, startTransition } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import gsap from 'gsap'
import { isFrameDrawable, frameSize } from '../hooks/useFrameSequence'
import { useHomeIntro } from '../context/HomeIntroContext'
import { chapterAt } from '../data/storyChapters'
import { DESKTOP_STOPS, MOBILE_STOPS } from '../lib/heroFrames'
import Particles from './Particles'
import { useLenis } from './SmoothScroll'
import { easeOutExpo } from '../lib/motion'
import { pinnedHeaderHeight, smoothScrollTo } from '../lib/smoothScroll'

const BG = '#0d0c0b'
const MAX_BEAT_SECONDS = 2.8
/** The closing beat stays short: the page moves on to the collection as soon as it ends. */
const FINAL_BEAT_SECONDS = 1.6
/** Finger travel (px) that counts as one swipe. */
const SWIPE_PX = 24
const WHEEL_DELTA = 20
/** Silence (ms) that ends a wheel / trackpad burst, so inertia counts as one step. */
const WHEEL_IDLE_MS = 200

function goToCollection(lenis) {
  const el = document.getElementById('collection')
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY - pinnedHeaderHeight() - 8
  if (lenis) lenis.scrollTo(top, { offset: 0, duration: 1.2 })
  else smoothScrollTo(top)
}

/** Replays the gauge's mist: 'puff' for a story beat, 'burst' for the closing one. */
function sprayGauge(gauge, kind) {
  if (!gauge) return
  delete gauge.dataset.spray
  // Reflow so the CSS animations restart when the same kind fires twice in a row
  void gauge.offsetWidth
  gauge.dataset.spray = kind
}

const CAP_KNURLS = [14, 16, 18, 20, 22, 24, 26]
/** Mist droplets: end offset (dx, dy) from the nozzle, radius, delay (s); `burst` ones only show on the closing spray. */
const MIST = [
  { dx: -14, dy: -5, r: 1.6, delay: 0 },
  { dx: -19, dy: -1, r: 2.1, delay: 0.04 },
  { dx: -16, dy: 3, r: 1.4, delay: 0.08 },
  { dx: -23, dy: -7, r: 1.2, delay: 0.1 },
  { dx: -25, dy: 1, r: 1.8, delay: 0.14 },
  { dx: -30, dy: -4, r: 2.4, delay: 0.18, burst: true },
  { dx: -34, dy: 3, r: 1.7, delay: 0.24, burst: true },
  { dx: -28, dy: -10, r: 1.5, delay: 0.3, burst: true },
  { dx: -38, dy: -2, r: 2.2, delay: 0.38, burst: true },
  { dx: -21, dy: 6, r: 1.3, delay: 0.44, burst: true },
]

/**
 * Upright perfume flacon that starts full and drains as the story plays, misting from its atomiser on each beat.
 * The liquid follows `--p` (0-1), set straight on the element by the RAF loop.
 */
function ScrollGauge({ ref, label, initial }) {
  const id = useId().replace(/:/g, '')
  return (
    <div
      ref={ref}
      className="hero-gauge flex flex-col items-center gap-2"
      style={{ '--p': initial }}
      data-idle={initial < 0.005 ? 'true' : 'false'}
    >
      <svg viewBox="0 0 40 74" className="h-14 w-auto overflow-visible sm:h-[4.5rem]" aria-hidden>
        <defs>
          <linearGradient id={`${id}-cap`} x1="0" x2="1">
            <stop offset="0" stopColor="#7d5e22" />
            <stop offset="0.35" stopColor="#f3e2b3" />
            <stop offset="0.6" stopColor="#c9a24a" />
            <stop offset="1" stopColor="#6e521d" />
          </linearGradient>
          <linearGradient id={`${id}-glass`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.1" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0.02" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.07" />
          </linearGradient>
          <linearGradient id={`${id}-liquid`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f0d58f" />
            <stop offset="0.25" stopColor="#d4af5a" />
            <stop offset="1" stopColor="#9a7428" />
          </linearGradient>
          <clipPath id={`${id}-body`}>
            <rect x="5" y="25" width="30" height="46" rx="5" />
          </clipPath>
        </defs>

        <g className="hero-gauge-mists">
          {MIST.map((m, i) => (
            <circle
              key={i}
              className={m.burst ? 'hero-gauge-mist hero-gauge-mist-burst' : 'hero-gauge-mist'}
              cx="15"
              cy="21.5"
              r={m.r}
              fill="#f3e2b3"
              style={{ '--dx': `${m.dx}px`, '--dy': `${m.dy}px`, '--delay': `${m.delay}s` }}
            />
          ))}
        </g>

        <g className="hero-gauge-cap">
          <rect x="11" y="1" width="18" height="15" rx="2" fill={`url(#${id}-cap)`} />
          {CAP_KNURLS.map((x) => (
            <line key={x} x1={x} y1="3" x2={x} y2="14" stroke="#000" strokeOpacity="0.22" strokeWidth="0.6" />
          ))}
          <rect x="13" y="16" width="14" height="3" fill="#a8842f" />
        </g>
        <rect x="15.5" y="19" width="9" height="5" fill="#fff" fillOpacity="0.06" stroke="#c9a24a" strokeOpacity="0.5" strokeWidth="0.6" />
        <circle cx="15.5" cy="21.5" r="0.7" fill="#0d0c0b" stroke="#c9a24a" strokeOpacity="0.6" strokeWidth="0.3" />

        <rect x="4" y="24" width="32" height="48" rx="6" fill="#141210" fillOpacity="0.6" />
        <g clipPath={`url(#${id}-body)`}>
          <rect
            className="hero-gauge-liquid"
            x="5"
            y="25"
            width="30"
            height="46"
            fill={`url(#${id}-liquid)`}
          />
          <rect className="hero-gauge-shine" x="-14" y="20" width="10" height="56" fill="#fff" fillOpacity="0.22" transform="skewX(-18)" />
        </g>
        <rect x="4" y="24" width="32" height="48" rx="6" fill={`url(#${id}-glass)`} stroke="#d4af5a" strokeOpacity="0.65" strokeWidth="0.9" />
        <rect x="7.5" y="27.5" width="25" height="41" rx="3.5" fill="none" stroke="#fff" strokeOpacity="0.09" strokeWidth="0.6" />
        <rect x="11" y="41" width="18" height="13" rx="1" fill="#0d0c0b" fillOpacity="0.75" stroke="#c9a24a" strokeOpacity="0.7" strokeWidth="0.6" />
        <line x1="14" y1="47.5" x2="26" y2="47.5" stroke="#c9a24a" strokeOpacity="0.6" strokeWidth="0.5" />
        <line x1="8" y1="30" x2="8" y2="62" stroke="#fff" strokeOpacity="0.28" strokeWidth="0.9" strokeLinecap="round" />
      </svg>
      <span className="text-[8px] tracking-[0.42em] text-warm-white/50 uppercase sm:text-[9px]">
        {label}
      </span>
    </div>
  )
}

/** Mist droplets — long throw from the atomiser (leftward spray fan). */
const LOADER_MIST = [
  { dx: -28, dy: -14, r: 1.6, delay: 0 },
  { dx: -42, dy: -6, r: 2.3, delay: 0.1 },
  { dx: -36, dy: 8, r: 1.5, delay: 0.2 },
  { dx: -54, dy: -16, r: 1.9, delay: 0.28 },
  { dx: -62, dy: 2, r: 2.6, delay: 0.38 },
  { dx: -48, dy: 14, r: 1.7, delay: 0.48 },
  { dx: -72, dy: -8, r: 2.2, delay: 0.58 },
  { dx: -58, dy: 10, r: 1.4, delay: 0.68 },
  { dx: -80, dy: -2, r: 2.0, delay: 0.78 },
  { dx: -44, dy: -20, r: 1.3, delay: 0.9 },
  { dx: -68, dy: 16, r: 1.8, delay: 1.0 },
  { dx: -88, dy: 4, r: 2.4, delay: 1.12 },
]

/** Keep the bottle on screen long enough to read, even when frames are cached. */
const LOADER_MIN_MS = 1800
const LOADER_HOLD_AFTER_READY_MS = 900
/** Single dissolve over the already-finished hero layout. */
const LOADER_EXIT_MS = 800

/**
 * Design D — atelier mist orbit.
 * Golden mist sprays from the nozzle; --p draws a champagne ring around the flacon.
 */
function HeroLoaderBottle({ progress }) {
  const id = useId().replace(/:/g, '')
  const p = Math.max(0, Math.min(1, progress))
  return (
    <div
      className="hero-loader-bottle"
      style={{ '--p': p }}
      data-misting={p < 0.995 ? 'true' : 'false'}
      aria-hidden
    >
      <svg viewBox="0 0 40 74" className="h-28 w-auto overflow-visible sm:h-36" aria-hidden>
        <defs>
          <linearGradient id={`${id}-cap`} x1="0" x2="1">
            <stop offset="0" stopColor="#7d5e22" />
            <stop offset="0.35" stopColor="#f3e2b3" />
            <stop offset="0.6" stopColor="#c9a24a" />
            <stop offset="1" stopColor="#6e521d" />
          </linearGradient>
          <linearGradient id={`${id}-glass`} x1="0" x2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.11" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0.02" />
            <stop offset="1" stopColor="#fff" stopOpacity="0.07" />
          </linearGradient>
          <linearGradient id={`${id}-liquid`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f0d58f" />
            <stop offset="0.3" stopColor="#d4af5a" />
            <stop offset="1" stopColor="#9a7428" />
          </linearGradient>
          <clipPath id={`${id}-body`}>
            <rect x="5" y="25" width="30" height="46" rx="5" />
          </clipPath>
        </defs>

        <g className="hero-loader-spray">
          {LOADER_MIST.map((m, i) => (
            <circle
              key={i}
              className="hero-loader-mist"
              cx="15.5"
              cy="21.5"
              r={m.r}
              fill="#f3e2b3"
              style={{ '--dx': `${m.dx}px`, '--dy': `${m.dy}px`, '--delay': `${m.delay}s` }}
            />
          ))}
        </g>

        <rect x="11" y="1" width="18" height="15" rx="2" fill={`url(#${id}-cap)`} />
        {CAP_KNURLS.map((x) => (
          <line key={x} x1={x} y1="3" x2={x} y2="14" stroke="#000" strokeOpacity="0.22" strokeWidth="0.6" />
        ))}
        <rect x="13" y="16" width="14" height="3" fill="#a8842f" />
        <rect x="15.5" y="19" width="9" height="5" fill="#fff" fillOpacity="0.06" stroke="#c9a24a" strokeOpacity="0.5" strokeWidth="0.6" />
        <circle cx="15.5" cy="21.5" r="0.7" fill="#0d0c0b" stroke="#c9a24a" strokeOpacity="0.6" strokeWidth="0.3" />

        <rect x="4" y="24" width="32" height="48" rx="6" fill="#141210" fillOpacity="0.78" />
        <g clipPath={`url(#${id}-body)`}>
          <rect
            className="hero-loader-liquid"
            x="5"
            y="25"
            width="30"
            height="46"
            fill={`url(#${id}-liquid)`}
          />
        </g>
        <rect x="4" y="24" width="32" height="48" rx="6" fill={`url(#${id}-glass)`} stroke="#d4af5a" strokeOpacity="0.68" strokeWidth="0.9" />
        <rect x="7.5" y="27.5" width="25" height="41" rx="3.5" fill="none" stroke="#fff" strokeOpacity="0.09" strokeWidth="0.6" />
        <rect x="11" y="41" width="18" height="13" rx="1" fill="#0d0c0b" fillOpacity="0.72" stroke="#c9a24a" strokeOpacity="0.65" strokeWidth="0.6" />
        <line x1="14" y1="47.5" x2="26" y2="47.5" stroke="#c9a24a" strokeOpacity="0.55" strokeWidth="0.5" />
        <line x1="8" y1="30" x2="8" y2="62" stroke="#fff" strokeOpacity="0.26" strokeWidth="0.9" strokeLinecap="round" />
      </svg>
    </div>
  )
}

function HeroLoader({ progress, reduceMotion }) {
  const pct = Math.max(0, Math.min(100, Math.round(progress * 100)))
  return (
    <motion.div
      className="absolute inset-0 z-[20] flex flex-col items-center justify-center bg-[#0d0c0b] px-6 will-change-[opacity,transform,filter]"
      initial={false}
      exit={
        reduceMotion
          ? { opacity: 0, transition: { duration: 0.12 } }
          : {
              opacity: 0,
              filter: 'blur(8px)',
              transition: { duration: LOADER_EXIT_MS / 1000, ease: easeOutExpo },
            }
      }
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={`Preparing the story, ${pct} percent`}
    >
      <HeroLoaderBottle progress={progress} />
      <motion.p
        className="mt-8 text-[10px] tracking-[0.42em] text-sand/70 uppercase sm:text-[11px]"
        exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
        transition={{ duration: 0.45, ease: easeOutExpo }}
      >
        Preparing the story
      </motion.p>
      <motion.p
        className="mt-3 tabular-nums text-[10px] tracking-[0.28em] text-warm-white/40"
        exit={reduceMotion ? undefined : { opacity: 0 }}
        transition={{ duration: 0.4, ease: easeOutExpo }}
      >
        {pct}%
      </motion.p>
    </motion.div>
  )
}

export default function Hero({
  getFrame,
  getExactFrame,
  priorityReady,
  priorityLoaded = 0,
  priorityTotal = 0,
  totalFrames,
  isMobile,
}) {
  const pinRef = useRef(null)
  const stickyRef = useRef(null)
  const canvasRef = useRef(null)
  const lenis = useLenis()
  const { setIntroActive } = useHomeIntro()

  const frameState = useRef({
    current: 1,
    target: 1,
    lastDrawn: -1,
    lastDrawnExact: false,
    lastGood: 1,
    pendingProgress: null,
    visible: true,
    running: false,
    /** @type {CanvasImageSource|null} */
    lastDrawable: null,
  })
  const coverRef = useRef({
    cw: 0,
    ch: 0,
    cssW: 0,
    cssH: 0,
    dpr: 1,
    // keyed by aspect ratio string → { dw, dh, dx, dy }
    cache: new Map(),
  })
  const rafRef = useRef(0)
  const chapterIdRef = useRef(null)
  const progressRef = useRef(0)
  const gaugeRef = useRef(null)
  const lenisRef = useRef(lenis)
  const lastTsRef = useRef(0)
  const showEndCtaRef = useRef(false)

  const [ready, setReady] = useState(false)
  const [showLoader, setShowLoader] = useState(true)
  const [chapter, setChapter] = useState(null)
  const [showEndCta, setShowEndCta] = useState(false)
  const [reduceMotion, setReduceMotion] = useState(false)
  const readyRef = useRef(false)
  const loaderShownAtRef = useRef(
    typeof performance !== 'undefined' ? performance.now() : Date.now(),
  )

  useEffect(() => {
    lenisRef.current = lenis
  }, [lenis])

  useEffect(() => {
    setIntroActive(true)
    return () => setIntroActive(false)
  }, [setIntroActive])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setReduceMotion(mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!priorityReady) {
      setReady(false)
      setShowLoader(true)
      readyRef.current = false
      setIntroActive(true)
      loaderShownAtRef.current =
        typeof performance !== 'undefined' ? performance.now() : Date.now()
      return undefined
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const elapsed = now - loaderShownAtRef.current
    const minMs = reduceMotion ? 500 : LOADER_MIN_MS
    const holdMs = reduceMotion ? 200 : LOADER_HOLD_AFTER_READY_MS
    const wait = Math.max(holdMs, minMs - elapsed)
    const dismissTimer = window.setTimeout(() => {
      // One finished hero under the dissolve: nav + framed canvas + copy together
      setReady(true)
      readyRef.current = true
      setShowLoader(false)
      setIntroActive(false)
    }, wait)
    return () => window.clearTimeout(dismissTimer)
  }, [priorityReady, reduceMotion, setIntroActive])

  // ── Canvas + single RAF loop ──────────────────────────────────────────
  useEffect(() => {
    if (!priorityReady) return undefined
    const canvas = canvasRef.current
    if (!canvas) return undefined

    const ctx = canvas.getContext('2d', {
      alpha: false,
      colorSpace: 'srgb',
      willReadFrequently: false,
    })
    if (!ctx) return undefined

    const smoothingQuality = isMobile ? 'medium' : 'high'
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = smoothingQuality

    // The frame set may have changed (orientation flip); never paint a stale set
    frameState.current.lastDrawable = null
    frameState.current.lastDrawn = -1
    frameState.current.lastDrawnExact = false

    let resizeTimer = 0

    const computeCover = (iw, ih, cw, ch) => {
      const key = `${iw}x${ih}@${cw}x${ch}`
      const cached = coverRef.current.cache.get(key)
      if (cached) return cached

      // Fill the screen. Extra is cropped; contain left black bars around the frame.
      const scale = Math.max(cw / iw, ch / ih)
      const dw = iw * scale
      const dh = ih * scale
      const rect = {
        dw,
        dh,
        dx: (cw - dw) / 2,
        dy: (ch - dh) / 2,
      }
      coverRef.current.cache.set(key, rect)
      return rect
    }

    const resize = () => {
      const rawDpr = window.devicePixelRatio || 1
      const dpr = Math.min(rawDpr, isMobile ? 1.5 : 2)
      const { clientWidth: w, clientHeight: h } = canvas
      if (w < 2 || h < 2) return

      // Avoid clearing the bitmap on iOS URL-bar / visualViewport jitter
      if (
        coverRef.current.cssW === w &&
        coverRef.current.cssH === h &&
        coverRef.current.dpr === dpr
      ) {
        return
      }

      canvas.width = Math.max(1, Math.floor(w * dpr))
      canvas.height = Math.max(1, Math.floor(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = smoothingQuality
      coverRef.current.cw = w
      coverRef.current.ch = h
      coverRef.current.cssW = w
      coverRef.current.cssH = h
      coverRef.current.dpr = dpr
      coverRef.current.cache.clear()
      frameState.current.lastDrawn = -1
      frameState.current.lastDrawnExact = false
      drawFrame(frameState.current.current)
    }

    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(resize, 250)
    }

    function resolveImage(index) {
      const rounded = Math.round(index)
      const direct = getExactFrame(rounded)
      if (isFrameDrawable(direct)) {
        frameState.current.lastGood = rounded
        return { img: direct, drawnIndex: rounded }
      }

      // Nearest loaded neighbour while the background pass fills gaps
      const nearest = getFrame(rounded)
      if (isFrameDrawable(nearest)) {
        return { img: nearest, drawnIndex: -1 }
      }

      if (isFrameDrawable(frameState.current.lastDrawable)) {
        return {
          img: frameState.current.lastDrawable,
          drawnIndex: frameState.current.lastGood,
        }
      }
      return null
    }

    function flushUiChrome(progress) {
      progressRef.current = progress
      const gauge = gaugeRef.current
      if (gauge) {
        gauge.style.setProperty('--p', progress.toFixed(4))
        gauge.dataset.idle = progress < 0.005 ? 'true' : 'false'
      }

      const next = chapterAt(progress)
      if (next.id !== chapterIdRef.current) {
        chapterIdRef.current = next.id
        startTransition(() => setChapter(next))
      }

      const atEnd = progress >= 0.88
      if (atEnd !== showEndCtaRef.current) {
        showEndCtaRef.current = atEnd
        setShowEndCta(atEnd)
      }
    }

    function paintDrawable(img, cw, ch) {
      const { w: iw, h: ih } = frameSize(img)
      if (iw < 1 || ih < 1) return false
      const { dw, dh, dx, dy } = computeCover(iw, ih, cw, ch)
      // Always fill first on mobile - prevents black bars / cleared-canvas flashes
      ctx.fillStyle = BG
      ctx.fillRect(0, 0, cw, ch)
      ctx.drawImage(img, dx, dy, dw, dh)
      return true
    }

    function drawFrame(index) {
      const rounded = Math.round(index)
      if (
        rounded === frameState.current.lastDrawn &&
        frameState.current.lastDrawnExact
      ) {
        return
      }

      const cw = coverRef.current.cw || canvas.clientWidth
      const ch = coverRef.current.ch || canvas.clientHeight
      if (cw < 2 || ch < 2) return

      const resolved = resolveImage(rounded)
      if (!resolved) {
        // Hold last frame - never leave a wiped/black canvas mid-scrub
        if (isFrameDrawable(frameState.current.lastDrawable)) {
          paintDrawable(frameState.current.lastDrawable, cw, ch)
        }
        return
      }

      const { img, drawnIndex } = resolved
      const exact = drawnIndex === rounded
      if (!paintDrawable(img, cw, ch)) return

      frameState.current.lastDrawable = img
      frameState.current.lastDrawn = rounded
      frameState.current.lastDrawnExact = exact
    }

    // Snappier on mobile so we spend less time between sparse loaded frames
    const easeFactor = isMobile ? 0.55 : 0.28

    const loop = (ts) => {
      rafRef.current = requestAnimationFrame(loop)
      if (!frameState.current.visible) {
        lastTsRef.current = ts
        return
      }

      const prev = lastTsRef.current || ts
      const dtMs = Math.min(50, Math.max(1, ts - prev))
      lastTsRef.current = ts

      const { current, target, pendingProgress } = frameState.current
      const delta = target - current

      if (Math.abs(delta) < 0.0005) {
        if (current !== target) {
          frameState.current.current = target
          drawFrame(target)
        } else if (
          !frameState.current.lastDrawnExact &&
          getExactFrame(Math.round(target))
        ) {
          drawFrame(target)
        }
      } else {
        // Frame-rate independent lerp (normalized to 60fps / 16.67ms)
        const t = 1 - Math.pow(1 - easeFactor, dtMs / 16.67)
        const next = current + delta * t
        frameState.current.current = next
        drawFrame(next)
      }

      if (pendingProgress != null) {
        frameState.current.pendingProgress = null
        flushUiChrome(pendingProgress)
      }
    }

    resize()
    const startFrame = frameState.current.target
    frameState.current.current = startFrame
    drawFrame(startFrame)
    frameState.current.pendingProgress = null
    flushUiChrome((startFrame - 1) / (totalFrames - 1))
    lastTsRef.current = 0
    frameState.current.running = true
    rafRef.current = requestAnimationFrame(loop)

    const ioTarget = stickyRef.current || canvas
    const io = new IntersectionObserver(
      ([entry]) => {
        frameState.current.visible = entry.isIntersecting
      },
      { threshold: 0.02, rootMargin: '10% 0px' },
    )
    io.observe(ioTarget)

    window.addEventListener('resize', onResize, { passive: true })
    const ro = new ResizeObserver(() => resize())
    ro.observe(canvas)
    return () => {
      frameState.current.running = false
      cancelAnimationFrame(rafRef.current)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
      ro.disconnect()
      io.disconnect()
    }
  }, [priorityReady, getFrame, getExactFrame, totalFrames, isMobile])

  // ── One scroll / swipe = one story beat ───────────────────────────────
  useEffect(() => {
    const hero = pinRef.current
    if (!hero) return undefined

    const stops = (isMobile ? MOBILE_STOPS : DESKTOP_STOPS).map((f) => Math.min(f, totalFrames))
    const last = stops.length - 1
    const preferReduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const playhead = { frame: stops[0] }
    let stop = 0
    let tween = null

    frameState.current.target = playhead.frame
    frameState.current.pendingProgress = 0

    const syncFrame = () => {
      frameState.current.target = playhead.frame
      frameState.current.pendingProgress = (playhead.frame - 1) / (totalFrames - 1)
    }

    const playing = () => Boolean(tween?.isActive())
    const canStep = (dir) => stop + dir >= 0 && stop + dir <= last
    const leave = () => goToCollection(lenisRef.current)
    const interactive = () => readyRef.current && priorityReady

    const step = (dir) => {
      if (!interactive()) return
      // Past the last beat, a forward gesture goes straight to the collection
      if (dir > 0 && stop === last) {
        if (!playing()) leave()
        return
      }
      if (!canStep(dir)) return
      const wasPlaying = playing()
      stop += dir
      tween?.kill()
      const final = dir > 0 && stop === last
      if (dir > 0) sprayGauge(gaugeRef.current, final ? 'burst' : 'puff')
      const distance = Math.abs(stops[stop] - playhead.frame)
      const duration = Math.min(MAX_BEAT_SECONDS, 0.7 + distance * 0.009)
      tween = gsap.to(playhead, {
        frame: stops[stop],
        duration: preferReduce ? 0.35 : final ? Math.min(FINAL_BEAT_SECONDS, duration) : duration,
        // Mid-flight retargets keep their momentum instead of easing in again
        ease: wasPlaying ? 'power2.out' : 'power1.inOut',
        onUpdate: syncFrame,
        onComplete: final ? () => window.scrollY <= 2 && leave() : undefined,
      })
    }

    // The story owns the gesture only while the hero fills the screen; going back past the first beat lets the page scroll
    const owns = (dir) =>
      interactive() &&
      window.scrollY <= 2 &&
      document.documentElement.style.overflow !== 'hidden' &&
      (canStep(dir) || playing() || (dir > 0 && Boolean(document.getElementById('collection'))))

    const inScope = (target) =>
      target instanceof Element &&
      !target.closest('[role="dialog"]') &&
      (hero.contains(target) || Boolean(target.closest('.site-nav')))

    let touch = null

    const onTouchStart = (e) => {
      touch =
        e.touches.length === 1 && inScope(e.target)
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY, dir: 0, dy: 0, owned: false, fired: false }
          : null
    }

    const onTouchMove = (e) => {
      if (!touch) return
      // Hold the viewport still while the story frames are still loading
      if (!interactive() && window.scrollY <= 2 && e.cancelable) {
        e.preventDefault()
        return
      }
      const t = e.touches[0]
      const dx = t.clientX - touch.x
      touch.dy = touch.y - t.clientY

      if (touch.dir === 0) {
        if (Math.abs(dx) < 3 && Math.abs(touch.dy) < 3) {
          // Direction unknown yet: hold the page still if either direction would play
          if (e.cancelable && (owns(1) || owns(-1))) e.preventDefault()
          return
        }
        if (Math.abs(dx) > Math.abs(touch.dy)) {
          touch = null
          return
        }
        touch.dir = touch.dy > 0 ? 1 : -1
        touch.owned = owns(touch.dir)
      }

      if (!touch.owned) return
      if (e.cancelable) e.preventDefault()
      if (!touch.fired && Math.abs(touch.dy) >= SWIPE_PX) {
        touch.fired = true
        step(touch.dir)
      }
    }

    const onTouchEnd = () => {
      // Short flicks that end before SWIPE_PX still count
      if (touch?.owned && !touch.fired && Math.abs(touch.dy) >= SWIPE_PX / 2) step(touch.dir)
      touch = null
    }

    let wheelBurst = false
    let wheelSum = 0
    let wheelTimer = 0

    const onWheel = (e) => {
      if (e.ctrlKey || !inScope(e.target)) return
      const dir = e.deltaY > 0 ? 1 : -1
      if (!interactive() && window.scrollY <= 2) {
        e.preventDefault()
        e.lenisStopPropagation = true
        return
      }
      if (!wheelBurst && !owns(dir)) return
      e.preventDefault()
      // Lenis skips events flagged like this, so it doesn't smooth-scroll the page underneath
      e.lenisStopPropagation = true
      window.clearTimeout(wheelTimer)
      wheelTimer = window.setTimeout(() => {
        wheelBurst = false
        wheelSum = 0
      }, WHEEL_IDLE_MS)
      if (wheelBurst) return
      wheelSum += e.deltaY
      if (Math.abs(wheelSum) >= WHEEL_DELTA) {
        wheelBurst = true
        step(dir)
      }
    }

    const KEY_DIR = { ArrowDown: 1, PageDown: 1, ArrowUp: -1, PageUp: -1 }
    const onKeyDown = (e) => {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (e.key === ' ' && e.target instanceof Element && e.target.closest('a, button')) return
      const dir = e.key === ' ' ? (e.shiftKey ? -1 : 1) : KEY_DIR[e.key]
      if (!dir || !owns(dir)) return
      e.preventDefault()
      step(dir)
    }

    // Capture phase: runs before Lenis's own window listeners
    const opts = { passive: false, capture: true }
    const passive = { passive: true, capture: true }
    window.addEventListener('touchstart', onTouchStart, passive)
    window.addEventListener('touchmove', onTouchMove, opts)
    window.addEventListener('touchend', onTouchEnd, passive)
    window.addEventListener('touchcancel', onTouchEnd, passive)
    window.addEventListener('wheel', onWheel, opts)
    window.addEventListener('keydown', onKeyDown, true)

    return () => {
      tween?.kill()
      window.clearTimeout(wheelTimer)
      window.removeEventListener('touchstart', onTouchStart, passive)
      window.removeEventListener('touchmove', onTouchMove, opts)
      window.removeEventListener('touchend', onTouchEnd, passive)
      window.removeEventListener('touchcancel', onTouchEnd, passive)
      window.removeEventListener('wheel', onWheel, opts)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [isMobile, totalFrames, priorityReady])

  const scrollToCollection = (e) => {
    e.preventDefault()
    goToCollection(lenis)
  }

  return (
    <section
      id="hero"
      ref={pinRef}
      className="relative bg-black"
      style={{ touchAction: 'pan-y' }}
      aria-label="SCENTINOVA - cinematic frame sequence"
    >
      <div
        ref={stickyRef}
        className={`hero-sticky sticky top-0 overflow-hidden bg-black ${
          isMobile ? 'flex w-full flex-col h-svh' : 'h-dvh'
        }`}
        style={{
          contain: 'layout paint size',
          transform: 'translateZ(0)',
          willChange: 'transform',
          touchAction: 'pan-y',
        }}
      >
        {isMobile && (
          <div
            className="shrink-0 bg-black"
            style={{ height: 'var(--header-visible-h)' }}
            aria-hidden
          />
        )}

        <div className={isMobile ? 'relative min-h-0 flex-1' : 'relative h-full w-full'}>
          <div className="pointer-events-none absolute inset-0 z-0 bg-luxury-dark" />

          <AnimatePresence>
            {showLoader && (
              <HeroLoader
                key="hero-loader"
                reduceMotion={reduceMotion}
                progress={
                  priorityTotal > 0
                    ? priorityLoaded / priorityTotal
                    : priorityReady
                      ? 1
                      : 0
                }
              />
            )}
          </AnimatePresence>

          <canvas
            ref={canvasRef}
            className="absolute inset-0 z-[1] h-full w-full"
            style={{
              imageRendering: 'auto',
              transform: 'translateZ(0)',
              backfaceVisibility: 'hidden',
              willChange: 'contents',
              contain: 'strict',
            }}
          />

          {isMobile ? (
            <>
              <div className="hero-vignette pointer-events-none absolute inset-0 z-[2]" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-[55%] bg-gradient-to-t from-black via-black/90 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-28 bg-black" />
            </>
          ) : (
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-16 bg-gradient-to-t from-black/70 to-transparent" />
          )}

          {!isMobile && (
            <div className="absolute inset-0 z-[3]">
              <Particles density={28} />
            </div>
          )}

          <div className={`pointer-events-none absolute inset-0 z-[5] flex px-5 sm:px-10 md:pl-24 lg:pl-36 ${
            isMobile ? 'items-end pb-[3.25rem]' : 'items-center pb-0'
          }`}>
            <AnimatePresence>
              {ready && (
                <motion.div
                  className="max-w-[15rem] pointer-events-auto text-left sm:max-w-md"
                  initial="hidden"
                  animate="show"
                  variants={{
                    hidden: {},
                    show: {
                      transition: { staggerChildren: 0.1, delayChildren: 0.08 },
                    },
                  }}
                >
                  <motion.p
                    className="mb-2 text-[8px] whitespace-nowrap tracking-[0.3em] text-sand/80 uppercase sm:mb-5 sm:text-[11px] sm:tracking-[0.42em] sm:text-sand"
                    variants={{
                      hidden: reduceMotion ? { opacity: 0 } : { opacity: 0, y: 32 },
                      show: { opacity: 1, y: 0 },
                    }}
                    transition={{ duration: reduceMotion ? 0.25 : 0.95, ease: easeOutExpo }}
                  >
                    SCENTINOVA · Heavenly Crafted
                  </motion.p>
                  <motion.h1
                    className="font-display text-[1.6rem] leading-[1.1] text-warm-white sm:text-5xl lg:text-6xl"
                    variants={{
                      hidden: reduceMotion ? { opacity: 0 } : { opacity: 0, y: 36 },
                      show: { opacity: 1, y: 0 },
                    }}
                    transition={{ duration: reduceMotion ? 0.25 : 1.05, ease: easeOutExpo }}
                  >
                    Fragrance as
                    <br />
                    <span className="text-champagne">presence.</span>
                  </motion.h1>
                  <motion.p
                    className="mt-6 hidden max-w-sm text-[15px] leading-relaxed text-sand/95 sm:block"
                    variants={{
                      hidden: reduceMotion ? { opacity: 0 } : { opacity: 0, y: 32 },
                      show: { opacity: 1, y: 0 },
                    }}
                    transition={{ duration: reduceMotion ? 0.25 : 1.0, ease: easeOutExpo }}
                  >
                    Signatures in crystal and gold - a private hour that stays.
                  </motion.p>

                  <AnimatePresence mode="wait">
                    {chapter && progressRef.current > 0.08 && !showEndCta && (
                      <motion.p
                        key={chapter.id}
                        className="mt-2.5 text-[8.5px] tracking-[0.22em] text-gold/80 uppercase sm:mt-5 sm:text-[11px] sm:tracking-[0.2em]"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.45 }}
                      >
                        {chapter.eyebrow} - {chapter.title}
                      </motion.p>
                    )}
                  </AnimatePresence>

                  <motion.div
                    className="mt-4 flex flex-wrap items-center gap-4 sm:mt-10 sm:gap-5"
                    variants={{
                      hidden: reduceMotion ? { opacity: 0 } : { opacity: 0, y: 32 },
                      show: { opacity: 1, y: 0 },
                    }}
                    transition={{ duration: reduceMotion ? 0.25 : 0.95, ease: easeOutExpo }}
                  >
                    <Link
                      to="/shop"
                      className="btn-luxury inline-flex items-center gap-2 border border-champagne/50 px-4 py-2 whitespace-nowrap text-warm-white max-sm:text-[9.5px]! max-sm:tracking-[0.2em]! sm:gap-3 sm:px-8 sm:py-3.5"
                    >
                      Discover the collection
                      <span aria-hidden>→</span>
                    </Link>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <motion.div
            className="pointer-events-none absolute inset-0 z-[6]"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: ready ? 1 : 0, y: ready ? 0 : 8 }}
            transition={{ delay: ready ? 0.08 : 0, duration: 0.55, ease: easeOutExpo }}
            aria-hidden={!ready}
          >
            <div className={`absolute right-5 sm:right-10 ${isMobile ? 'bottom-[3.25rem]' : 'bottom-7'}`}>
              <ScrollGauge ref={gaugeRef} label={isMobile ? 'Swipe' : 'Scroll'} initial={progressRef.current} />
            </div>
            <button
              type="button"
              onClick={scrollToCollection}
              tabIndex={ready ? 0 : -1}
              disabled={!ready}
              className={`pointer-events-auto absolute inset-x-0 mx-auto w-max uppercase text-warm-white/40 disabled:pointer-events-none ${
                isMobile
                  ? 'bottom-2 px-3 py-1.5 text-[8.5px] tracking-[0.32em]'
                  : 'bottom-1 px-2 py-0.5 text-[8px] tracking-[0.22em]'
              }`}
            >
              Skip to the collection <span aria-hidden className="text-gold">↓</span>
            </button>
          </motion.div>
        </div>
      </div>
    </section>
  )
}

