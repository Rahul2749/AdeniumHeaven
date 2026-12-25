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
const featuredPhotos = [
  ...featuredIds.map((id) => nurseryPhotoById[id]),
  ...nurseryPhotos.filter((photo) => !featuredIds.includes(photo.id)),
]

gsap.registerPlugin(ScrollTrigger)

export default function Collection() {
  const { products, photosById, config } = useCommerce()
  const sectionRef = useRef(null)
  const [showAll, setShowAll] = useState(false)
  const listings = products.map(product => ({ product, photo: photosById[product.photoId] }))
    .filter(entry => entry.photo)
  const photos = config ? [
    ...listings.filter(({ product }) => !nurseryPhotoById[product.id]).reverse(),
    ...featuredPhotos.flatMap(photo => listings.filter(({ product }) => product.id === photo.id)),
  ] : featuredPhotos.map(photo => ({ photo }))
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
  }, [showAll, products])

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
        {visiblePhotos.map(({ photo, product }) => (
          <PlantCard
            key={product?.id || photo.id}
            photo={photo}
            product={product}
          />
        ))}
      </div>

      <div className="collection-cta">
        <p className="collection-photo-note">
          Bloom names are descriptive. Enquire for confirmed variety and
          availability.
        </p>
        <p className="collection-photo-count" role="status">
          Showing {visiblePhotos.length} of {photos.length} plants
        </p>
        {!showAll && (
          <button
            type="button"
            className="view-all-btn"
            aria-expanded={showAll}
            aria-controls="nursery-photo-grid"
            onClick={() => setShowAll(true)}
          >
            View all {photos.length} plants{' '}
            <span className="arrow-right" aria-hidden="true">
              →
            </span>
          </button>
        )}
      </div>
    </section>
  )
}
