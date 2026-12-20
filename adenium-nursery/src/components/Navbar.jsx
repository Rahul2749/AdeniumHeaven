import { useEffect, useRef, useState } from 'react'
import './Navbar.css'
import { ShoppingBag, UserRound } from 'lucide-react'
import { useCommerce } from '../commerce/CommerceContext'

const links = [
  { label: 'Collection', id: 'collection' },
  { label: 'Our nursery', id: 'about' },
  { label: 'Our process', id: 'process' },
  { label: 'Plant care', id: 'care' },
  { label: 'Contact', id: 'contact' },
]

export default function Navbar({ commerce = false }) {
  const { count } = useCommerce()
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const dialogRef = useRef(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const previousOverflow = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => { document.documentElement.style.overflow = previousOverflow }
  }, [menuOpen])

  const openMenu = () => {
    dialogRef.current.showModal()
    setMenuOpen(true)
  }
  const closeMenu = () => dialogRef.current.close()

  return (
    <header className={`navbar ${scrolled ? 'scrolled' : ''} ${commerce ? 'commerce-navbar' : ''}`}>
      <a href="#main-content" className="skip-link">Skip to content</a>
      <div className="navbar-inner">
        <a className="navbar-logo" href="#home" aria-label="Adenium Heaven — home">Adenium Heaven</a>
        <nav className="navbar-links" aria-label="Main navigation">
          {links.slice(0, 2).map(link => (
            <a key={link.id} className="nav-link" href={`#${link.id}`}>{link.label}</a>
          ))}
        </nav>
        <div className="navbar-commerce-links">
          <a href="#/account" aria-label="Customer account"><UserRound aria-hidden="true" /><span className="nav-account-label">Account</span></a>
          <a href="#/cart" aria-label={`Shopping bag, ${count} items`}><ShoppingBag aria-hidden="true" /><span>{count}</span></a>
        </div>
        <button type="button" className="navbar-menu-toggle" onClick={openMenu}
          aria-expanded={menuOpen} aria-controls="nursery-menu" aria-haspopup="dialog">Menu</button>
      </div>
      <dialog ref={dialogRef} id="nursery-menu" className="nursery-menu"
        aria-labelledby="nursery-menu-title" data-lenis-prevent
        onClose={() => setMenuOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) closeMenu() }}>
        <div className="nursery-menu-inner">
          <div className="nursery-menu-header">
            <p id="nursery-menu-title">Adenium Heaven</p>
            <button type="button" className="nursery-menu-close" onClick={closeMenu}>Close <span aria-hidden="true">×</span></button>
          </div>
          <nav className="nursery-menu-links" aria-label="All sections">
            <a href="#/feedback" onClick={closeMenu}>Feedback & questions</a>
            <a href="#/shop" onClick={closeMenu}><span className="nursery-menu-index" aria-hidden="true">↗</span>Shop the nursery<span className="nursery-menu-arrow" aria-hidden="true">↗</span></a>
            {links.map((link, index) => (
              <a key={link.id} href={`#${link.id}`} onClick={closeMenu}>
                <span className="nursery-menu-index" aria-hidden="true">0{index + 1}</span>
                {link.label}<span className="nursery-menu-arrow" aria-hidden="true">↗</span>
              </a>
            ))}
          </nav>
          <p className="nursery-menu-footer">Grown with patience. &nbsp; Tumsar, India · Est. 2020</p>
        </div>
      </dialog>
    </header>
  )
}
