import { AUTHOR, CONTACT_EMAIL, NAME, PILOT, PILOT_HREF, PILOT_MAIL, THESIS, YEAR } from '../brand'
import Mark from './Mark'
import { to } from './Nav'

export default function Footer() {
  return (
    <footer className="footer" id="footer" data-label={NAME}>
      <div className="wrap footer__grid">
        <div className="footer__brand">
          <Mark size={30} />
          <p>
            <strong>{NAME}</strong>
            <br />
            Project specific entourage.
          </p>
        </div>
        {/* the contact and the call to action (brand.ts): the mail link always, and the call to action to the demo
            window (PILOT_HREF, since 2026-12-09); were its link ever this footer, the footer's own would ask by mail.
            No Pages column since 2026-12-08 (the author's ask): the nav and the ruler lead round the page. */}
        <div className="footer__col">
          <p className="label">Contact</p>
          {/* the author's name over the address (2026-12-09, the author's ask) */}
          <p className="footer__who">{AUTHOR}</p>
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
      </div>
      <div className="wrap footer__base label">
        <span>
          © {YEAR} {NAME} · {AUTHOR}
        </span>
      </div>
    </footer>
  )
}
