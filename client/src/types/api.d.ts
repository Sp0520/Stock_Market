export interface PriceAlert {
  id: string;
  userId?: number | string;
  symbol: string;
  condition: 'ABOVE' | 'BELOW';
  targetPrice: number;
  note?: string;
  triggered: boolean;
  createdAt: string;
  triggeredAt?: string | null;
  triggeredPrice?: number | null;
}

export interface WatchlistGroup {
  id: string;
  name: string;
  symbols: string[];
  isDefault?: boolean;
  createdAt: string;
}

export interface BacktestTrade {
  entryDate: string;
  exitDate: string;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  pnl: number;
  returnPct: number;
}

export interface BacktestResult {
  strategy: 'SMA_CROSS' | 'EMA_CROSS' | 'RSI_MEAN_REVERSION' | 'MACD_SIGNAL';
  candlesTested: number;
  initialCapital: number;
  finalCapital: number;
  netProfit: number;
  totalReturnPct: number;
  buyAndHoldReturnPct: number;
  alphaPct: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  openPositionShares: number;
  trades: BacktestTrade[];
  equityCurve: Array<{ date: string; equity: number; price: number }>;
}

export interface BracketOrderResponse {
  ocoGroupId: string;
  targetOrder: Record<string, unknown>;
  stopLossOrder: Record<string, unknown>;
}
