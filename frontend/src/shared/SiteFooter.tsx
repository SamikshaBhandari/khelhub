type SiteFooterProps = {
  role: string | null;
};

const currentYear = new Date().getFullYear();

export function SiteFooter({ role }: SiteFooterProps) {
  const destination = role === 'owner'
    ? '#ground-form'
    : role === 'admin'
      ? '#requests-title'
      : role === 'player-dashboard'
        ? '#player-bookings'
        : role === 'owner-pending-dashboard'
          ? '#owner-pending-status'
          : '#grounds';
  const actionLabel = role === 'owner'
    ? 'Manage grounds'
    : role === 'admin'
      ? 'Review applications'
      : role === 'player-dashboard'
        ? 'My bookings'
        : role === 'owner-pending-dashboard'
          ? 'Application status'
          : 'Browse futsal grounds';

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-about">
          <a className="brand footer-brand" href="#top" aria-label="KhelHub home">
            <span className="brand-mark">K</span>
            <span>Khel<span>Hub</span></span>
          </a>
          <p>Find your court, book your time, and get back to the game.</p>
        </div>
        <div className="footer-links">
          <span className="footer-label">QUICK LINK</span>
          <a href={destination}>{actionLabel}</a>
          <a href="#top">Back to top ↑</a>
        </div>
        <div className="footer-note">
          <span className="footer-label">MADE FOR THE GAME</span>
          <p>One place to discover and book local futsal grounds.</p>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {currentYear} KhelHub</span>
        <span>Play more. Plan less.</span>
      </div>
    </footer>
  );
}
