import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import './About.css'
import NurseryPhoto from './NurseryPhoto'
import { nurseryPhotoById } from '../data/nurseryPhotos'

gsap.registerPlugin(ScrollTrigger)

export default function About() {
  const sectionRef = useRef(null)

  useEffect(() => {
    const ctx = gsap.context(() => {
      // Left side - slide in from left
      gsap.fromTo(
        '.about-left',
        { opacity: 0, x: -60 },
        {
          opacity: 1,
          x: 0,
          duration: 1,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.about-container',
            start: 'top 80%',
            end: 'top 40%',
            toggleActions: 'play none none none',
          },
        },
      )

      // Right side - slide in from right
      gsap.fromTo(
        '.about-right',
        { opacity: 0, x: 60 },
        {
          opacity: 1,
          x: 0,
          duration: 1,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.about-container',
            start: 'top 75%',
            end: 'top 35%',
            toggleActions: 'play none none none',
          },
        },
      )

      // Stats bar
      gsap.fromTo(
        '.about-stats',
        { opacity: 0, y: 40 },
        {
          opacity: 1,
          y: 0,
          duration: 0.8,
          ease: 'power3.out',
          scrollTrigger: {
            trigger: '.about-stats',
            start: 'top 85%',
            toggleActions: 'play none none none',
          },
        },
      )

      // Feature items stagger
      gsap.fromTo(
        '.feature-item',
        { opacity: 0, x: 20 },
        {
          opacity: 1,
          x: 0,
          duration: 0.6,
          stagger: 0.15,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: '.about-features',
            start: 'top 85%',
            toggleActions: 'play none none none',
          },
        },
      )
    }, sectionRef)

    return () => ctx.revert()
  }, [])

  return (
    <section
      id="about"
      className="about"
      ref={sectionRef}
      aria-label="About Adenium Heaven nursery"
    >
      <div className="about-container">
        <div className="about-left" style={{ opacity: 0 }}>
          <div className="about-image-grid">
            <div className="img-card img-card--large">
              <div className="img-placeholder main-plant">
                <NurseryPhoto
                  photo={nurseryPhotoById['arabicum-broad-caudex']}
                  sizes="(max-width: 960px) 55vw, 30vw"
                  fit="contain"
                />
              </div>
              <div className="img-label">Grown in our nursery</div>
            </div>
            <div className="img-card img-card--small">
              <div className="img-placeholder ceramic-pots">
                <NurseryPhoto
                  photo={nurseryPhotoById['white-rose-picotee']}
                  sizes="(max-width: 960px) 40vw, 25vw"
                />
              </div>
              <div className="img-label">A closer look</div>
            </div>
            <div className="about-badge-float">
              <span>✦</span>
              <span>Our own photographs</span>
            </div>
          </div>
        </div>

        <div className="about-right" style={{ opacity: 0 }}>
          <div className="section-eyebrow">About Adenium Heaven</div>
          <h2 className="about-headline">
            Where Science Meets
            <br />
            <em>the Art of Growing</em>
          </h2>
          <p className="about-body">
            Nestled in the heart of Tumsar, our Adenium nursery in India is
            devoted to cultivating extraordinary Desert Rose plants. We believe
            each plant carries a unique story — from the arid deserts of Arabia
            to your living room window.
          </p>
          <p className="about-body">
            When you buy Adenium online with us, every plant arrives in
            hand-selected ceramic vessels with personalised care guidance and
            the promise of decades of bloom. We don't just sell plants — we
            begin relationships between growers and their living art.
          </p>

          <div className="about-features">
            {[
              {
                icon: '◈',
                title: 'Hand Grafted',
                desc: 'Each specimen grafted by our master horticulturalists',
              },
              {
                icon: '◉',
                title: 'Ethically Grown',
                desc: 'Zero synthetic hormones, sustainable practices throughout',
              },
              {
                icon: '◐',
                title: 'Expert Support',
                desc: 'Lifetime care consultation included with every purchase',
              },
            ].map((f) => (
              <div
                key={f.title}
                className="feature-item"
                style={{ opacity: 0 }}
              >
                <div className="feature-icon">{f.icon}</div>
                <div>
                  <div className="feature-title">{f.title}</div>
                  <div className="feature-desc">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>
          <section
            id="nursery-numbers"
            className="about-stats"
            aria-labelledby="nursery-numbers-title"
          >
            <p id="nursery-numbers-title" className="sr-only">
              Our nursery, in numbers
            </p>
            <dl className="about-stats-grid">
              {[
                { number: '200', mark: '+', label: 'Adenium varieties' },
                { number: '1,000', mark: '+', label: 'Plants delivered' },
                { number: '98', mark: '%', label: 'Survival rate' },
                { number: '4.9', mark: '★', label: 'Customer rating' },
              ].map((stat) => (
                <div key={stat.label} className="about-stat">
                  <dt className="about-stat-label">{stat.label}</dt>
                  <dd className="about-stat-num">
                    {stat.number}
                    <span
                      className={`about-stat-mark${stat.mark === '★' ? ' about-stat-mark--star' : ''}`}
                    >
                      {stat.mark}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
      </div>
    </section>
  )
}
