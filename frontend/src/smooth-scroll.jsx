import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { ReactLenis, useLenis } from 'lenis/react'
import 'lenis/dist/lenis.css'

gsap.registerPlugin(ScrollTrigger, useGSAP)
// One motion language for every tween: fast start, long soft landing. Matches --ease-out in index.css.
gsap.defaults({ ease: 'expo.out', duration: 0.8 })

export const MOTION_OK = '(prefers-reduced-motion: no-preference)'

function ScrollTriggerSync() {
  useLenis(ScrollTrigger.update)
  return null
}

// BrowserRouter keeps the old scroll offset, so a menu opened from the bottom of the list
// would start halfway down its detail page.
function RouteScrollReset() {
  const { pathname } = useLocation()
  const lenis = useLenis()
  useEffect(() => {
    if (lenis) lenis.scrollTo(0, { immediate: true })
    else window.scrollTo(0, 0)
  }, [pathname, lenis])
  return null
}

/** Lenis smooth scroll driven by the GSAP ticker; skipped entirely for reduced-motion users. */
export function SmoothScroll({ children }) {
  const lenisRef = useRef(null)
  const reduceMotion = typeof window !== 'undefined' && !window.matchMedia(MOTION_OK).matches

  useEffect(() => {
    if (reduceMotion) return
    function update(time) {
      lenisRef.current?.lenis?.raf(time * 1000)
    }
    gsap.ticker.add(update)
    gsap.ticker.lagSmoothing(0)
    return () => gsap.ticker.remove(update)
  }, [reduceMotion])

  if (reduceMotion) return <><RouteScrollReset />{children}</>
  return (
    <ReactLenis root options={{ autoRaf: false, anchors: true }} ref={lenisRef}>
      <ScrollTriggerSync />
      <RouteScrollReset />
      {children}
    </ReactLenis>
  )
}
