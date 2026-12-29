import { useState, useEffect } from 'react';
import { ShieldAlert, X, FileText, Lock, Info } from 'lucide-react';

const LEGAL_SECTIONS = {
  disclaimer: {
    title: 'Paper Trading & Educational Disclaimer',
    icon: ShieldAlert,
    paragraphs: [
      'FinNexa is a paper-trading, educational, and portfolio-analytics web application. It is NOT registered with SEBI (Securities and Exchange Board of India) as a stock broker, investment advisor, research analyst, or portfolio manager.',
      'All default balances, equity/F&O executions, mutual fund investments, SIP schedules, and IPO ASBA applications run in a simulated sandbox environment using virtual funds that carry no monetary value.',
      'Market quotes, charts, and news may be delayed, cached, or simulated during off-market hours or upstream outages. Do not rely on this platform for real-money trading decisions.',
      'Nothing displayed on this platform—including AI insights, backtests, tax estimates, or calculators—constitutes financial, legal, or tax advice. Always consult a SEBI-registered advisor before investing real money.'
    ]
  },
  terms: {
    title: 'Terms of Service',
    icon: FileText,
    paragraphs: [
      'By using FinNexa, you agree to use the platform strictly for personal learning, simulation, and portfolio visualization purposes.',
      'Virtual wallet balances, simulated profits/losses, and mock payment confirmations cannot be withdrawn or redeemed for real currency.',
      'If you optionally connect an external third-party broker API (such as DhanHQ, Upstox, Zerodha Kite, or Angel One), you are solely responsible for your broker credentials, API permissions, and any real-money orders placed through your broker account.',
      'The service is provided "as is" without warranties of uninterrupted availability, data accuracy, or fitness for a particular purpose. We may reset sandbox data, modify features, or suspend abusive accounts at any time.'
    ]
  },
  privacy: {
    title: 'Privacy Policy',
    icon: Lock,
    paragraphs: [
      'We collect only the information required to provide your account and sandbox portfolio experience (such as name, email, mobile number, and optional profile fields).',
      'Authentication sessions use signed JWT tokens and HttpOnly cookies with server-side revocation on logout. Passwords are hashed using bcrypt.',
      'If you voluntarily link a broker API token, credentials are encrypted at rest using AES-256-GCM. Do not enter sensitive real-world financial credentials if you are testing on a public demo instance.',
      'We do not sell your personal information to third parties. To request account or data deletion, contact the platform administrator.'
    ]
  }
};

export function LegalFooter() {
  const [activeDoc, setActiveDoc] = useState(null);

  useEffect(() => {
    if (!activeDoc) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setActiveDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc]);

  const current = activeDoc ? LEGAL_SECTIONS[activeDoc] : null;
  const Icon = current ? current.icon : Info;

  return (
    <>
      <footer className="relative z-10 border-t border-white/10 bg-slate-950/70 backdrop-blur-md px-4 sm:px-6 lg:px-10 py-4 mb-16 lg:mb-0">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
          <div className="flex items-center gap-2 text-center sm:text-left">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              <strong className="text-amber-300 font-semibold">Paper Trading &amp; Educational Beta</strong>
              {' '}— Not SEBI Registered. Quotes may be delayed or simulated.
            </span>
          </div>
          <nav aria-label="Legal" className="flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setActiveDoc('disclaimer')}
              className="hover:text-cyan-400 transition-colors font-medium"
            >
              Disclaimer
            </button>
            <button
              type="button"
              onClick={() => setActiveDoc('terms')}
              className="hover:text-cyan-400 transition-colors font-medium"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => setActiveDoc('privacy')}
              className="hover:text-cyan-400 transition-colors font-medium"
            >
              Privacy
            </button>
          </nav>
        </div>
      </footer>

      {current && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
          onClick={() => setActiveDoc(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/15 bg-slate-900 text-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Icon className="w-4 h-4 text-cyan-400" aria-hidden="true" />
                <h2 id="legal-modal-title" className="text-sm font-bold text-white">
                  {current.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                aria-label="Close legal notice"
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs leading-relaxed text-slate-300 max-h-[65vh] overflow-y-auto">
              {current.paragraphs.map((text, idx) => (
                <p key={idx}>{text}</p>
              ))}
            </div>
            <div className="px-5 py-3 border-t border-white/10 flex justify-end bg-slate-950/50">
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default LegalFooter;
