import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import NurseryPhoto from './NurseryPhoto'
import { nurseryPhotos, nurseryPhotoById, photoEnquiryUrl } from '../data/nurseryPhotos'
import './Collection.css'

const featuredIds = ['crimson-rose-double', 'white-rose-picotee', 'lemon-blush', 'arabicum-broad-caudex', 'arabicum-fine-branches', 'arabicum-pink-blooms', 'ruby-single', 'burgundy-white-splash', 'peach-blush-double']
const photos = [...featuredIds.map(id => nurseryPhotoById[id]), ...nurseryPhotos.filter(photo => !featuredIds.includes(photo.id))]

gsap.registerPlugin(ScrollTrigger)

export default function Collection() {
  const sectionRef = useRef(null)
  const [showAll, setShowAll] = useState(false)
  const visiblePhotos = showAll ? photos : photos.slice(0, 9)

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo('.collection-header', { opacity: 0, y: 30 }, {
        opacity: 1, y: 0, duration: 0.7,
        scrollTrigger: { trigger: '.collection-header', start: 'top 90%', once: true },
      })
    }, sectionRef)
    return () => ctx.revert()
  }, [])

  useEffect(() => { ScrollTrigger.refresh() }, [showAll])

  return (
    <section id="collection" className="collection" ref={sectionRef} aria-labelledby="collection-title">
      <div className="collection-header">
        <div className="section-eyebrow">Photographed at our nursery</div>
        <h2 id="collection-title" className="collection-headline">Real plants.<br /><em>Remarkable blooms.</em></h2>
        <p className="collection-sub">A closer look at what we grow in Tumsar. Every photograph below is from our own nursery.</p>
        <p className="collection-photo-note">Names describe the blooms pictured. Ask us for the variety, current availability and price.</p>
      </div>

      <div id="nursery-photo-grid" className="collection-grid">
        {visiblePhotos.map(photo => (
          <article key={photo.id} className="plant-card" aria-labelledby={`photo-title-${photo.id}`}>
            <div className={`card-visual${photo.wholePlant ? ' card-visual--whole-plant' : ''}`}>
              <NurseryPhoto photo={photo} className="plant-image" fit={photo.wholePlant ? 'contain' : 'cover'} />
              <span className="card-photo-reference">{photo.reference}</span>
            </div>
            <div className="card-info">
              <p className="card-species">{photo.group}</p>
              <h3 id={`photo-title-${photo.id}`} className="card-name">{photo.name}</h3>
              <a className="card-enquire" href={photoEnquiryUrl(photo)} target="_blank" rel="noopener noreferrer" aria-label={`Enquire on WhatsApp about ${photo.name}, photo ${photo.reference}`}>
                Enquire about this plant <span aria-hidden="true">↗</span>
              </a>
            </div>
          </article>
        ))}
      </div>

      <div className="collection-cta">
        <p className="collection-photo-count" role="status">Showing {visiblePhotos.length} of {photos.length} nursery photographs</p>
        {!showAll && <button type="button" className="view-all-btn" aria-expanded={showAll} aria-controls="nursery-photo-grid" onClick={() => setShowAll(true)}>
          View all {photos.length} photographs <span className="arrow-right" aria-hidden="true">→</span>
        </button>}
      </div>
    </section>
  )
}
