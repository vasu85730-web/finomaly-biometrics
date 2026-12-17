'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function SiteHeader() {
  const pathname = usePathname();
  const navLinks = [
    { href: '/', label: 'Overview' },
    { href: '/demo', label: 'Typing lab' },
    { href: '/challenge', label: 'Two-person test' },
    { href: '/audit', label: 'Audit log' },
  ];

  return (
    <header className="site-header">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <nav className="container nav-shell" aria-label="Main navigation">
        <Link className="wordmark" href="/" aria-label="Finomaly home">
          <span className="brand-square" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="1" y="5" width="2" height="6" rx="1" fill="#ffffff" />
              <rect x="4.5" y="2" width="2" height="10" rx="1" fill="#ffffff" />
              <rect x="8" y="4" width="2" height="7" rx="1" fill="#6EE7B7" />
              <rect x="11.5" y="6" width="1.5" height="4" rx="0.75" fill="#ffffff" />
            </svg>
          </span>
          Finomaly
        </Link>

        <div className="nav-links">
          {navLinks.map(a => (
            <Link
              key={a.href}
              href={a.href}
              className={pathname === a.href ? 'nav-link active' : 'nav-link'}
              aria-current={pathname === a.href ? 'page' : undefined}
            >
              {a.label}
            </Link>
          ))}
        </div>

        <div className="nav-actions">
          <span className="nav-note">
            <span className="status-dot" />
            O(1) Engine Active
          </span>
          <Link href="/demo" className="btn btn-primary small">
            Launch Typing Lab
          </Link>
        </div>
      </nav>
    </header>
  );
}
