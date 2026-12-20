import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import './index.css'

import Navbar from './components/Navbar'
import Hero from './components/Hero'
import About from './components/About'
import AdeniumTypes from './components/AdeniumTypes'
import Collection from './components/Collection'
import Process from './components/Process'
import CareGuide from './components/CareGuide'
import GraftingMethods from './components/GraftingMethods'
import BonsaiTechniques from './components/BonsaiTechniques'
import Testimonials from './components/Testimonials'
import CTA from './components/CTA'
import Footer from './components/Footer'
import Cursor from './components/Cursor'

gsap.registerPlugin(ScrollTrigger)
const Shop = lazy(() => import('./commerce/Shop'))

export default function App() {
  const lenisRef = useRef(null)
  const [route, setRoute] = useState(window.location.hash)
  const commerce = route.startsWith('#/')

  useEffect(() => {
    const update = () => setRoute(window.location.hash)
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])

  useEffect(() => {
    if (commerce) return
    document.title = 'Adenium Heaven | Premium Adenium Plants & Desert Rose Nursery'
    // Force scroll to top on refresh
    if ('scrollRestoration' in history) {
      history.scrollRestoration = 'manual'
    }
    window.scrollTo(0, 0)
    const anchorFrame = requestAnimationFrame(() => {
      const anchor = window.location.hash.slice(1)
      if (anchor) document.getElementById(anchor)?.scrollIntoView()
    })

    const lenis = new Lenis({
      duration: 1.8,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smooth: true,
      smoothTouch: false,
      touchMultiplier: 1.5,
    })
    lenisRef.current = lenis

    // Sync Lenis with GSAP ScrollTrigger
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (time) => {
      lenis.raf(time * 1000)
    }
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)

    return () => {
      cancelAnimationFrame(anchorFrame)
      lenis.destroy()
      gsap.ticker.remove(tick)
    }
  }, [commerce])

  if (commerce) return <><Navbar commerce /><main id="main-content"><Suspense fallback={<p style={{ padding: '120px 24px' }}>Opening the nursery…</p>}><Shop route={route} /></Suspense></main></>

  return (
    <>
      <Cursor />
      <Navbar />
      <main id="main-content" aria-label="Main content">
        <Hero />
        <Collection />
        <About />
        <AdeniumTypes />
        <Process />
        <CareGuide />
        <GraftingMethods />
        <BonsaiTechniques />
        <Testimonials />
        <CTA />
      </main>
      <Footer />
    </>
  )
}
