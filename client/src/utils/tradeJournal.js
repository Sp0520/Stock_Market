export const TRADE_JOURNAL_TAGS = [
  'Swing',
  'Intraday',
  'Long-Term',
  'Breakout',
  'Pullback',
  'Earnings',
  'Rebalance',
  'Hedge'
];

const STORAGE_KEY = 'finnexa_trade_journal';

export function loadTradeJournal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveTradeJournalEntry(orderId, { tag = '', note = '' }, existingMap = null) {
  if (!orderId) return existingMap || {};
  const next = { ...(existingMap || loadTradeJournal()) };
  const cleanTag = String(tag || '').trim();
  const cleanNote = String(note || '').trim().slice(0, 500);
  if (!cleanTag && !cleanNote) {
    delete next[orderId];
  } else {
    next[orderId] = {
      tag: cleanTag,
      note: cleanNote,
      updatedAt: new Date().toISOString()
    };
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}
