import { CONTACT_EMAIL, NAME, PILOT, PILOT_HREF, PILOT_MAIL, THESIS, YEAR } from '../brand'
import { footerLinks, ORDER } from '../pages/order'
import Mark from './Mark'
import { link, to } from './Nav'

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
        {/* the contact and the call to action (brand.ts: placeholders until the author has the real ones). While the
            pilot's link is this footer, the footer's own asks by mail. */}
        <div className="footer__col">
          <p className="label">Contact</p>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          <a className="footer__cta" {...to(PILOT_HREF === '/#footer' ? PILOT_MAIL : PILOT_HREF)}>
            {PILOT} <span aria-hidden="true">→</span>
          </a>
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
