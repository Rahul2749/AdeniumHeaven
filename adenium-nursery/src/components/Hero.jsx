import './Hero.css'

export default function Hero() {
  return (
    <section id="home" className="hero specimen-hero" aria-labelledby="specimen-title">
      <picture className="specimen-image">
        <source media="(max-width: 600px)" srcSet="/images/living-specimen-mobile.webp" />
        <img
          src="/images/living-specimen-desktop.webp"
          alt="A sculptural Adenium arabicum with pink flowers, an intricate ancient caudex, and a shallow charcoal pot on raw stone."
          width="1585"
          height="992"
          fetchPriority="high"
          decoding="async"
        />
      </picture>
      <div className="specimen-caption">
        <div className="specimen-label">
          <p className="specimen-species">Adenium arabicum</p>
          <h1 id="specimen-title">Living sculptures.</h1>
        </div>
        <a className="specimen-scroll" href="#about" aria-label="Discover our nursery">
          <span className="specimen-scroll-line" aria-hidden="true" />
          <span>Grown with patience</span>
        </a>
        <a className="specimen-explore" href="#collection">
          Explore plants <span aria-hidden="true">↗</span>
        </a>
      </div>
    </section>
  )
}
