import Link from 'next/link';

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div>
          <strong>Finomaly</strong>
          <p className="small text-muted">
            Built by Vasu Sharma.
          </p>
        </div>
        <div className="footer-right">
          <span className="small text-muted">
            Continuous behavioral identity shield · Zero PII keystroke storage.
          </span>
          <div style={{ display: 'flex', gap: 16 }}>
            <Link href="/demo">Typing lab</Link>
            <Link href="/challenge">Two-person test</Link>
            <Link href="/audit">Audit log</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
