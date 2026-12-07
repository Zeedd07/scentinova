/**
 * Home hero intro gate — while active, storefront chrome (nav/logo/Buy Now) stays hidden.
 */
import { createContext, useCallback, useContext, useMemo, useState } from 'react'

const HomeIntroContext = createContext(null)

function initialIntroActive() {
  if (typeof window === 'undefined') return false
  const path = window.location.pathname
  return path === '/' || path === ''
}

export function HomeIntroProvider({ children }) {
  // Home starts chrome-hidden so the first paint never flashes the navbar over the loader
  const [introActive, setIntroActiveState] = useState(initialIntroActive)

  const setIntroActive = useCallback((next) => {
    setIntroActiveState(Boolean(next))
  }, [])

  const value = useMemo(
    () => ({
      introActive,
      setIntroActive,
    }),
    [introActive, setIntroActive],
  )

  return (
    <HomeIntroContext.Provider value={value}>{children}</HomeIntroContext.Provider>
  )
}

export function useHomeIntro() {
  const ctx = useContext(HomeIntroContext)
  if (!ctx) {
    throw new Error('useHomeIntro must be used within HomeIntroProvider')
  }
  return ctx
}
