import { useState } from 'react';
import {
  ShieldCheck,
  MessageSquare,
  Wand2,
  Newspaper,
  Send,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import {
  checkTradeRisk,
  askAiCopilot,
  runNaturalLanguageStrategy,
  fetchAiNewsDigest
} from '../../services/api.js';

const TABS = [
  { id: 'coach', label: 'Risk Coach', icon: ShieldCheck },
  { id: 'copilot', label: 'AI Copilot', icon: MessageSquare },
  { id: 'strategy', label: 'NL Strategy', icon: Wand2 },
  { id: 'news', label: 'News Digest', icon: Newspaper }
];

const QUICK_PROMPTS = [
  'Why is my portfolio risk high or low?',
  'Explain STCG vs LTCG tax in India',
  'How should I test an RSI strategy?'
];

const STRATEGY_PRESETS = [
  'Test buying RELIANCE when RSI is below 30 over 6 months with ₹1 lakh',
  'Backtest TCS MACD crossover for 180 days with ₹50,000',
  'Test INFY EMA crossover over 1 year with ₹2 lakh'
];

export function AiTradeSuitePanel() {
  const [activeTab, setActiveTab] = useState('coach');

  // Pre-Trade Risk Coach state
  const [riskForm, setRiskForm] = useState({
    symbol: 'RELIANCE',
    side: 'BUY',
    qty: '10',
    price: '',
    stopLoss: '',
    target: ''
  });
  const [riskResult, setRiskResult] = useState(null);
  const [riskLoading, setRiskLoading] = useState(false);

  // AI Copilot state
  const [copilotLang, setCopilotLang] = useState('en');
  const [copilotInput, setCopilotInput] = useState('');
  const [copilotMessages, setCopilotMessages] = useState([
    {
      role: 'assistant',
      text: 'Ask me about your sandbox portfolio diversification, risk concentration, backtests, or Indian STCG/LTCG tax rules.',
      mode: 'RULE_BASED_SANDBOX'
    }
  ]);
  const [copilotLoading, setCopilotLoading] = useState(false);

  // NL Strategy Tester state
  const [strategyPrompt, setStrategyPrompt] = useState(STRATEGY_PRESETS[0]);
  const [strategyResult, setStrategyResult] = useState(null);
  const [strategyLoading, setStrategyLoading] = useState(false);

  // News Digest state
  const [newsSymbol, setNewsSymbol] = useState('NIFTY');
  const [newsDigest, setNewsDigest] = useState(null);
  const [newsLoading, setNewsLoading] = useState(false);

  const [panelError, setPanelError] = useState(null);

  const handleRunRiskCheck = async (e) => {
    e.preventDefault();
    setPanelError(null);
    setRiskLoading(true);
    try {
      const res = await checkTradeRisk({
        symbol: riskForm.symbol,
        side: riskForm.side,
        qty: Number(riskForm.qty),
        price: riskForm.price ? Number(riskForm.price) : undefined,
        stopLoss: riskForm.stopLoss ? Number(riskForm.stopLoss) : undefined,
        target: riskForm.target ? Number(riskForm.target) : undefined
      });
      setRiskResult(res.data || res);
    } catch (err) {
      setPanelError(err.message || 'Unable to run risk check.');
    } finally {
      setRiskLoading(false);
    }
  };

  const handleAskCopilot = async (questionOverride) => {
    const q = String(questionOverride ?? copilotInput).trim();
    if (!q || copilotLoading) return;
    setPanelError(null);
    setCopilotInput('');
    setCopilotMessages((prev) => [...prev, { role: 'user', text: q }]);
    setCopilotLoading(true);
    try {
      const res = await askAiCopilot({ question: q, language: copilotLang });
      setCopilotMessages((prev) => [
        ...prev,
        { role: 'assistant', text: res.reply, mode: res.mode }
      ]);
    } catch (err) {
      setPanelError(err.message || 'Unable to reach AI Copilot.');
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleRunStrategy = async (promptOverride) => {
    const prompt = String(promptOverride ?? strategyPrompt).trim();
    if (!prompt) return;
    setPanelError(null);
    setStrategyLoading(true);
    try {
      const res = await runNaturalLanguageStrategy(prompt);
      setStrategyResult(res);
    } catch (err) {
      setPanelError(err.message || 'Unable to parse strategy.');
    } finally {
      setStrategyLoading(false);
    }
  };

  const handleLoadNewsDigest = async (forceRefresh = false) => {
    setPanelError(null);
    setNewsLoading(true);
    try {
      const res = await fetchAiNewsDigest({ symbol: newsSymbol, forceRefresh });
      setNewsDigest(res.data || res);
    } catch (err) {
      setPanelError(err.message || 'Unable to load news digest.');
    } finally {
      setNewsLoading(false);
    }
  };

  const riskBadgeClass = (level) => {
    if (level === 'HIGH') return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
    if (level === 'MEDIUM') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  };

  return (
    <div className="glass-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider">
            AI Trade Assistant Suite
          </h3>
          <p className="text-[11px] text-slate-400">
            Educational risk checks, multilingual copilot, natural-language backtesting, and headline sentiment.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setPanelError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                activeTab === id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {panelError && (
        <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2">
          {panelError}
        </div>
      )}

      {/* Tab 1: Pre-Trade Risk Coach */}
      {activeTab === 'coach' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleRunRiskCheck} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Symbol</span>
                <input
                  value={riskForm.symbol}
                  onChange={(e) => setRiskForm((p) => ({ ...p, symbol: e.target.value.toUpperCase() }))}
                  placeholder="RELIANCE"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Side</span>
                <select
                  value={riskForm.side}
                  onChange={(e) => setRiskForm((p) => ({ ...p, side: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white"
                >
                  <option value="BUY">BUY</option>
                  <option value="SELL">SELL</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Quantity</span>
                <input
                  type="number"
                  min="1"
                  value={riskForm.qty}
                  onChange={(e) => setRiskForm((p) => ({ ...p, qty: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Entry Price (optional)</span>
                <input
                  type="number"
                  step="0.05"
                  value={riskForm.price}
                  onChange={(e) => setRiskForm((p) => ({ ...p, price: e.target.value }))}
                  placeholder="Auto LTP"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Stop-Loss (optional)</span>
                <input
                  type="number"
                  step="0.05"
                  value={riskForm.stopLoss}
                  onChange={(e) => setRiskForm((p) => ({ ...p, stopLoss: e.target.value }))}
                  placeholder="e.g. 2400"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-slate-400 uppercase font-semibold">Target (optional)</span>
                <input
                  type="number"
                  step="0.05"
                  value={riskForm.target}
                  onChange={(e) => setRiskForm((p) => ({ ...p, target: e.target.value }))}
                  placeholder="e.g. 2800"
                  className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-white/10 text-white font-mono"
                />
              </label>
            </div>
            <button
              type="submit"
              disabled={riskLoading}
              className="w-full py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-colors disabled:opacity-60"
            >
              {riskLoading ? 'Analyzing Risk...' : 'Analyze Pre-Trade Risk'}
            </button>
          </form>

          <div className="bg-slate-950/60 border border-white/5 rounded-2xl p-4 space-y-3">
            {!riskResult ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Enter an order on the left to check position sizing, sector concentration, charges drag, and stop-loss risk-to-reward.
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 font-semibold block">Risk Verdict</span>
                    <span className="text-xl font-black text-white font-mono">{riskResult.riskScore} / 100</span>
                  </div>
                  <span className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${riskBadgeClass(riskResult.riskLevel)}`}>
                    {riskResult.riskLevel} RISK
                  </span>
                </div>
                <p className="text-xs text-slate-300">{riskResult.summary}</p>
                {riskResult.valid && (
                  <div className="grid grid-cols-3 gap-2 text-[10px] font-mono">
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                      <span className="text-slate-400 block font-sans">Order Value</span>
                      <span className="text-white font-bold">₹{Number(riskResult.orderValue).toLocaleString('en-IN')}</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                      <span className="text-slate-400 block font-sans">Stock Weight</span>
                      <span className="text-cyan-300 font-bold">{riskResult.portfolioImpactPct}%</span>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                      <span className="text-slate-400 block font-sans">Est. Charges</span>
                      <span className="text-amber-300 font-bold">₹{riskResult.estimatedCharges}</span>
                    </div>
                  </div>
                )}
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {(riskResult.checks || []).map((c) => (
                    <div key={c.id} className="flex items-start gap-2 text-[11px] bg-slate-900/60 p-2 rounded-lg border border-white/5">
                      {c.severity === 'LOW' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${c.severity === 'HIGH' ? 'text-rose-400' : 'text-amber-400'}`} />
                      )}
                      <div>
                        <span className="font-semibold text-white">{c.title}: </span>
                        <span className="text-slate-300">{c.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: AI Copilot Chat */}
      {activeTab === 'copilot' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleAskCopilot(q)}
                  className="text-[10px] px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/20"
                >
                  {q}
                </button>
              ))}
            </div>
            <select
              value={copilotLang}
              onChange={(e) => setCopilotLang(e.target.value)}
              aria-label="Copilot language"
              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 text-white"
            >
              <option value="en">English</option>
              <option value="hi">हिंदी</option>
              <option value="gu">ગુજરાતી</option>
            </select>
          </div>

          <div className="bg-slate-950/60 border border-white/5 rounded-2xl p-3 space-y-2.5 max-h-64 overflow-y-auto">
            {copilotMessages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-cyan-500/15 border border-cyan-500/25 text-white ml-8'
                    : 'bg-slate-900/90 border border-white/5 text-slate-200 mr-8'
                }`}
              >
                <p>{m.text}</p>
                {m.mode && m.role === 'assistant' && (
                  <span className="text-[9px] font-mono text-slate-500 mt-1 block">
                    Mode: {m.mode === 'GEMINI_LIVE' ? 'Gemini AI' : 'Rule-Based Sandbox'}
                  </span>
                )}
              </div>
            ))}
            {copilotLoading && (
              <div className="text-xs text-slate-400 px-3 py-2">Thinking...</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskCopilot();
            }}
            className="flex gap-2"
          >
            <input
              value={copilotInput}
              onChange={(e) => setCopilotInput(e.target.value)}
              placeholder="Ask about your portfolio, risk, tax, or strategies..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
            />
            <button
              type="submit"
              disabled={copilotLoading}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              Ask
            </button>
          </form>
        </div>
      )}

      {/* Tab 3: Natural-Language Strategy Tester */}
      {activeTab === 'strategy' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {STRATEGY_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setStrategyPrompt(p);
                  handleRunStrategy(p);
                }}
                className="text-[10px] px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/10"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRunStrategy();
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <input
              value={strategyPrompt}
              onChange={(e) => setStrategyPrompt(e.target.value)}
              placeholder='e.g. "Test buying TCS when RSI is below 30 for 6 months with ₹1 lakh"'
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white"
            />
            <button
              type="submit"
              disabled={strategyLoading}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold disabled:opacity-60"
            >
              {strategyLoading ? 'Running...' : 'Parse & Backtest'}
            </button>
          </form>

          {strategyResult && (
            <div className="bg-slate-950/60 border border-white/5 rounded-2xl p-4 space-y-3">
              <p className="text-xs text-cyan-300 font-medium">{strategyResult.explanation}</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div className="p-3 rounded-xl bg-slate-900/80 border border-white/5">
                  <span className="text-[10px] text-slate-400 block font-sans">Total Return</span>
                  <span className={`font-bold ${(strategyResult.result?.totalReturnPct ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {strategyResult.result?.totalReturnPct ?? 0}%
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/80 border border-white/5">
                  <span className="text-[10px] text-slate-400 block font-sans">Buy &amp; Hold</span>
                  <span className="text-white font-bold">{strategyResult.result?.buyAndHoldReturnPct ?? 0}%</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/80 border border-white/5">
                  <span className="text-[10px] text-slate-400 block font-sans">Win Rate</span>
                  <span className="text-cyan-300 font-bold">{strategyResult.result?.winRatePct ?? 0}%</span>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/80 border border-white/5">
                  <span className="text-[10px] text-slate-400 block font-sans">Max Drawdown</span>
                  <span className="text-rose-400 font-bold">{strategyResult.result?.maxDrawdownPct ?? 0}%</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: News Sentiment Digest */}
      {activeTab === 'news' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              value={newsSymbol}
              onChange={(e) => setNewsSymbol(e.target.value.toUpperCase())}
              placeholder="Symbol (e.g. NIFTY, RELIANCE, TCS)"
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white font-mono"
            />
            <button
              type="button"
              onClick={() => handleLoadNewsDigest(false)}
              disabled={newsLoading}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold disabled:opacity-60"
            >
              {newsLoading ? 'Analyzing...' : 'Generate Digest'}
            </button>
            <button
              type="button"
              onClick={() => handleLoadNewsDigest(true)}
              disabled={newsLoading}
              aria-label="Refresh news digest"
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 text-xs inline-flex items-center justify-center"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          {newsDigest && (
            <div className="bg-slate-950/60 border border-white/5 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block">
                    {newsDigest.symbol} Sentiment Score
                  </span>
                  <span className="text-xl font-black text-white font-mono">
                    {newsDigest.sentimentScore} / 100
                  </span>
                </div>
                <span className={`px-3 py-1 rounded-lg border text-xs font-extrabold ${
                  newsDigest.overallSentiment === 'POSITIVE'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : newsDigest.overallSentiment === 'NEGATIVE'
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : 'bg-slate-700/40 text-slate-200 border-white/10'
                }`}>
                  {newsDigest.overallSentiment}
                </span>
              </div>
              <p className="text-xs text-slate-300">{newsDigest.summary}</p>
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {(newsDigest.items || []).map((item, idx) => (
                  <div key={idx} className="flex items-start justify-between gap-3 bg-slate-900/60 p-2.5 rounded-lg border border-white/5 text-xs">
                    <div>
                      <p className="text-white font-medium leading-snug">{item.title}</p>
                      <span className="text-[10px] text-slate-400">{item.source}</span>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded shrink-0 ${
                      item.sentiment === 'POSITIVE'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : item.sentiment === 'NEGATIVE'
                          ? 'bg-rose-500/15 text-rose-400'
                          : 'bg-slate-700/40 text-slate-300'
                    }`}>
                      {item.sentiment}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center gap-1.5 text-[10px] text-amber-300/90 border-t border-white/5 pt-3">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        <span>Educational paper-trading AI tools only — not SEBI-registered investment advice.</span>
      </div>
    </div>
  );
}

export default AiTradeSuitePanel;
