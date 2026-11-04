import './NurseryPhoto.css'

export default function NurseryPhoto({ photo, className = '', sizes = '(max-width: 600px) 100vw, (max-width: 960px) 50vw, 33vw', fit = 'cover' }) {
  return (
    <img
      src={photo.src}
      srcSet={photo.srcSet}
      sizes={sizes}
      alt={photo.alt}
      width="1080"
      height="1440"
      className={`nursery-photo ${className}`}
      loading="lazy"
      decoding="async"
      style={{ objectFit: fit, objectPosition: photo.position, '--photo-brightness': photo.brightness }}
    />
  )
}
