import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import PlantCard from '../commerce/PlantCard'
import { nurseryPhotos, nurseryPhotoById } from '../data/nurseryPhotos'
import './Collection.css'
import { useCommerce } from '../commerce/CommerceContext'

const featuredIds = [
  'crimson-rose-double',
  'white-rose-picotee',
  'lemon-blush',
  'arabicum-broad-caudex',
  'arabicum-fine-branches',
  'arabicum-pink-blooms',
  'ruby-single',
  'burgundy-white-splash',
  'peach-blush-double',
]
const photos = [
  ...featuredIds.map((id) => nurseryPhotoById[id]),
  ...nurseryPhotos.filter((photo) => !featuredIds.includes(photo.id)),
]

gsap.registerPlugin(ScrollTrigger)

export default function Collection() {
  const { products, photosById } = useCommerce()
  const sectionRef = useRef(null)
  const [showAll, setShowAll] = useState(false)
  const visiblePhotos = showAll ? photos : photos.slice(0, 9)

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(
        '.collection-header',
        { opacity: 0, y: 30 },
        {
          opacity: 1,
          y: 0,
          duration: 0.7,
          scrollTrigger: {
            trigger: '.collection-header',
            start: 'top 90%',
            once: true,
          },
        },
      )
    }, sectionRef)
    return () => ctx.revert()
  }, [])

  useEffect(() => {
    ScrollTrigger.refresh()
  }, [showAll])

  return (
    <section
      id="collection"
      className="collection"
      ref={sectionRef}
      aria-labelledby="collection-title"
    >
      <div className="collection-header">
        <div className="collection-topline">
          <p className="collection-kicker">Shop our plants</p>
          <a className="collection-shop-link" href="#/shop">
            View shop
          </a>
        </div>
        <h2 id="collection-title" className="collection-headline">
          Real plants. Remarkable blooms.
        </h2>
        <p className="collection-sub">Our own nursery photos · Tumsar</p>
      </div>

      <div id="nursery-photo-grid" className="collection-grid">
        {visiblePhotos.map((photo) => (
          <PlantCard
            key={photo.id}
            photo={photosById[photo.id] || photo}
            product={products.find((p) => p.id === photo.id)}
          />
        ))}
      </div>

      <div className="collection-cta">
        <p className="collection-photo-note">
          Bloom names are descriptive. Enquire for confirmed variety and
          availability.
        </p>
        <p className="collection-photo-count" role="status">
          Showing {visiblePhotos.length} of {photos.length} nursery photographs
        </p>
        {!showAll && (
          <button
            type="button"
            className="view-all-btn"
            aria-expanded={showAll}
            aria-controls="nursery-photo-grid"
            onClick={() => setShowAll(true)}
          >
            View all {photos.length} photographs{' '}
            <span className="arrow-right" aria-hidden="true">
              →
            </span>
          </button>
        )}
      </div>
    </section>
  )
}
