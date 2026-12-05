import { NAME, THESIS, YEAR } from '../brand'
import { footerLinks, ORDER } from '../pages/order'
import Mark from './Mark'
import { link } from './Nav'

export default function Footer() {
  return (
    <footer className="footer" id="footer" data-label={NAME}>
      <div className="wrap footer__grid">
        <div className="footer__brand">
          <Mark size={30} />
          <p>
            <strong>{NAME}</strong>
            <br />
            Project-specific entourage.
          </p>
        </div>
        <div className="footer__col">
          <p className="label">Research</p>
          <p>
            Grows out of the thesis <em>{THESIS}</em>, {YEAR}.
          </p>
        </div>
        <div className="footer__col">
          <p className="label">Data</p>
          <p>
            Clinic: BSI (2020) “Medical-Dental Test Files,” buildingSMART International, CC BY 4.0; benches and exam
            tables added for this page. Apartment: Swiss Dwellings v3.0.0, Archilyse AG, CC BY 4.0.
          </p>
        </div>
        <nav className="footer__col" aria-label="Footer">
          <p className="label">Pages</p>
          <a href="/" onClick={link('/')}>
            Home
          </a>
          {/* the home page's sections that have a footer link, in page order (pages/order.ts) */}
          {footerLinks(ORDER).map((l) => (
            <a key={l.href} href={l.href} onClick={link(l.href)}>
              {l.label}
            </a>
          ))}
          <a href="/manifesto" onClick={link('/manifesto')}>
            Manifesto
          </a>
        </nav>
      </div>
      <div className="wrap footer__base label">
        <span>
          © {YEAR} {NAME}
        </span>
      </div>
    </footer>
  )
}
