import React from 'react';
import { useNavigate } from 'react-router-dom';
import './Footer.css';

/**
 * Global Platform Footer
 * Provides platform summary, exploration links, policy information, and admin portal access.
 */
function Footer() {
  const navigate = useNavigate();

  return (
    <footer className="footer">
      <div className="footer-container">
        {/* Column 1: Platform Mission */}
        <div className="footer-column brand-column">
          <h3 className="footer-brand">Crowd-Fund</h3>
          <p className="footer-description">
            Empowering creators and communities to bring their boldest ideas to life.
            Back a project today and make an impact.
          </p>
          <p>
            Developed to provide critical assistance and funds to people in emergencies,
            healthcare needs, educational support, and community initiatives.
          </p>
          <p>Every contribution, big or small, helps create real change.</p>
        </div>

        {/* Column 2: Navigation & Discovery */}
        <div className="footer-column">
          <h4>Explore</h4>
          <ul className="footer-links">
            <li>
              <button type="button" className="footer-nav-btn" onClick={() => navigate('/create-programme')}>
                Start a Programme
              </button>
            </li>
            <li>
              <button type="button" className="footer-nav-btn" onClick={() => navigate('/dashboard')}>
                My Dashboard
              </button>
            </li>
            <li>
              <button type="button" className="footer-nav-btn" onClick={() => navigate('/donation-history')}>
                Contribution History
              </button>
            </li>
            <li>
              <button type="button" className="footer-nav-btn" onClick={() => navigate('/query-form')}>
                Get Support
              </button>
            </li>
          </ul>
        </div>

        {/* Column 3: Support & Policies */}
        <div className="footer-column">
          <h4>Support & Legal</h4>
          <ul className="footer-links">
            <li>
              <button type="button" className="footer-nav-btn" onClick={() => navigate('/query-form')}>
                Help Center & Connect
              </button>
            </li>
            <li><span className="footer-static-link">Trust & Safety Verified</span></li>
            <li><span className="footer-static-link">Terms of Service</span></li>
            <li><span className="footer-static-link">Privacy Policy</span></li>
          </ul>
        </div>
      </div>

      {/* Bottom Bar: Copyright & Admin Portal Link */}
      <div className="footer-bottom">
        <p>&copy; {new Date().getFullYear()} Crowd-Fund Platform. All rights reserved.</p>
        <button
          type="button"
          onClick={() => navigate('/admin-login')}
          className="footer-admin-link"
          title="Authorized Administrator Portal"
        >
          Admin Portal
        </button>
      </div>
    </footer>
  );
}

export default Footer;