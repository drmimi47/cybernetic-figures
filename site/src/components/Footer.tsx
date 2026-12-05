import { NAME, THESIS, YEAR } from '../brand'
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
          <a href="/#every-body" onClick={link('/#every-body')}>
            Every body
          </a>
          <a href="/#posable" onClick={link('/#posable')}>
            Posable
          </a>
          <a href="/#plugins" onClick={link('/#plugins')}>
            Plugins
          </a>
          <a href="/#system" onClick={link('/#system')}>
            The system
          </a>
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
