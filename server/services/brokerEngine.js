const crypto = require('crypto');
const { IS_PRODUCTION, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = require('../config/env');
const { timingSafeHexEqual } = require('../utils/crypto');
const { upsertRazorpayOrderDb, markRazorpayOrderPaidDb } = require('./dataRepo');

// Server-side order registry & payment idempotency ledger
const PENDING_RAZORPAY_ORDERS = new Map();
const USED_RAZORPAY_PAYMENTS = new Set();

function recordRazorpayOrder({ orderId, userId, amountInr, mode }) {
  if (!orderId) return;
  PENDING_RAZORPAY_ORDERS.set(orderId, {
    orderId,
    userId,
    amountInr: Number(amountInr),
    mode,
    status: 'created',
    createdAt: Date.now()
  });
  if (orderId) {
    upsertRazorpayOrderDb({ orderId, userId, amountInr: Number(amountInr), mode }).catch(() => {});
  }
  // Bound memory: prune orders older than 24h
  if (PENDING_RAZORPAY_ORDERS.size > 5000) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const [k, v] of PENDING_RAZORPAY_ORDERS.entries()) {
      if (v.createdAt < cutoff) PENDING_RAZORPAY_ORDERS.delete(k);
    }
  }
}

function getRazorpayOrder(orderId) {
  return PENDING_RAZORPAY_ORDERS.get(orderId) || null;
}

function markRazorpayOrderPaid(orderId, paymentId) {
  const existing = PENDING_RAZORPAY_ORDERS.get(orderId);
  if (existing) {
    existing.status = 'paid';
    existing.paymentId = paymentId;
  }
  if (paymentId) {
    USED_RAZORPAY_PAYMENTS.add(paymentId);
    markRazorpayOrderPaidDb(orderId, paymentId).catch(() => {});
  }
}

function isRazorpayPaymentUsed(paymentId) {
  return Boolean(paymentId && USED_RAZORPAY_PAYMENTS.has(paymentId));
}

const SUPPORTED_BROKERS = [
  {
    id: 'DHAN',
    name: 'DhanHQ',
    authFields: ['clientId', 'accessToken'],
    docsHint: 'web.dhan.co -> My Profile -> Access DhanHQ APIs'
  },
  {
    id: 'UPSTOX',
    name: 'Upstox API v2',
    authFields: ['apiKey', 'accessToken'],
    docsHint: 'account.upstox.com/developer/apps -> Generate Access Token'
  },
  {
    id: 'ZERODHA',
    name: 'Zerodha Kite Connect',
    authFields: ['apiKey', 'accessToken'],
    docsHint: 'developers.kite.trade -> App API Key & Daily Access Token'
  },
  {
    id: 'ANGELONE',
    name: 'Angel One SmartAPI',
    authFields: ['clientId', 'apiKey', 'accessToken'],
    docsHint: 'smartapi.angelbroking.com -> API Key & Session JWT Token'
  }
];

function getBrokerHeaders(brokerId, creds) {
  switch (brokerId) {
    case 'DHAN':
      return {
        'Content-Type': 'application/json',
        'access-token': creds.accessToken,
        'client-id': creds.clientId || ''
      };
    case 'UPSTOX':
      return {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${creds.accessToken}`
      };
    case 'ZERODHA':
      return {
        'X-Kite-Version': '3',
        'Authorization': `token ${creds.apiKey}:${creds.accessToken}`
      };
    case 'ANGELONE':
      return {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': `Bearer ${creds.accessToken}`,
        'X-PrivateKey': creds.apiKey || '',
        'X-UserType': 'USER',
        'X-SourceID': 'WEB',
        'X-ClientLocalIP': '127.0.0.1',
        'X-ClientPublicIP': '127.0.0.1',
        'X-MACAddress': '00:00:00:00:00:00'
      };
    default:
      return { 'Content-Type': 'application/json' };
  }
}

async function fetchBrokerFunds(brokerId, creds) {
  const headers = getBrokerHeaders(brokerId, creds);

  if (brokerId === 'DHAN') {
    const res = await fetch('https://api.dhan.co/v2/fundlimit', {
      signal: AbortSignal.timeout(6000),
      headers
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.errorMessage || json.message || `DhanHQ error (${res.status})`);
    return {
      availableBalance: parseFloat(json.availabelBalance ?? json.availableBalance ?? 0),
      utilizedMargin: parseFloat(json.utilizedAmount ?? 0),
      collateral: parseFloat(json.collateralAmount ?? 0),
      raw: json
    };
  }

  if (brokerId === 'UPSTOX') {
    const res = await fetch('https://api.upstox.com/v2/user/get-funds-and-margin', {
      signal: AbortSignal.timeout(6000),
      headers
    });
    const json = await res.json();
    if (!res.ok || json.status === 'error') {
      throw new Error(json.errors?.[0]?.message || `Upstox error (${res.status})`);
    }
    const eq = json.data?.equity || {};
    return {
      availableBalance: parseFloat(eq.available_margin ?? 0),
      utilizedMargin: parseFloat(eq.used_margin ?? 0),
      collateral: parseFloat(eq.adhoc_margin ?? 0),
      raw: json.data
    };
  }

  if (brokerId === 'ZERODHA') {
    const res = await fetch('https://api.kite.trade/user/margins', {
      signal: AbortSignal.timeout(6000),
      headers
    });
    const json = await res.json();
    if (!res.ok || json.status === 'error') {
      throw new Error(json.message || `Zerodha Kite error (${res.status})`);
    }
    const eq = json.data?.equity || {};
    return {
      availableBalance: parseFloat(eq.net ?? eq.available?.live_balance ?? 0),
      utilizedMargin: parseFloat(eq.utilised?.debits ?? 0),
      collateral: parseFloat(eq.available?.collateral ?? 0),
      raw: json.data
    };
  }

  if (brokerId === 'ANGELONE') {
    const res = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/user/v1/getRMS', {
      signal: AbortSignal.timeout(6000),
      headers
    });
    const json = await res.json();
    if (!res.ok || json.status === false) {
      throw new Error(json.message || `Angel One SmartAPI error (${res.status})`);
    }
    const d = json.data || {};
    return {
      availableBalance: parseFloat(d.availablecash ?? d.net ?? 0),
      utilizedMargin: parseFloat(d.utiliseddebits ?? 0),
      collateral: parseFloat(d.collateral ?? 0),
      raw: d
    };
  }

  throw new Error(`Unsupported broker: ${brokerId}`);
}

async function fetchBrokerHoldings(brokerId, creds) {
  const headers = getBrokerHeaders(brokerId, creds);

  if (brokerId === 'DHAN') {
    const res = await fetch('https://api.dhan.co/v2/holdings', { signal: AbortSignal.timeout(6000), headers });
    const json = await res.json();
    if (!res.ok) throw new Error(json.errorMessage || `DhanHQ holdings error (${res.status})`);
    const arr = Array.isArray(json) ? json : (json.data || []);
    return arr.map(h => ({
      symbol: h.tradingSymbol,
      exchange: h.exchange || 'NSE',
      qty: h.totalQty || h.availableQty || 0,
      avgPrice: parseFloat(h.avgCostPrice || 0),
      ltp: parseFloat(h.lastTradedPrice || h.avgCostPrice || 0),
      pnl: parseFloat((((h.lastTradedPrice || h.avgCostPrice || 0) - (h.avgCostPrice || 0)) * (h.totalQty || 0)).toFixed(2))
    }));
  }

  if (brokerId === 'UPSTOX') {
    const res = await fetch('https://api.upstox.com/v2/portfolio/long-term-holdings', { signal: AbortSignal.timeout(6000), headers });
    const json = await res.json();
    if (!res.ok) throw new Error(json.errors?.[0]?.message || `Upstox holdings error (${res.status})`);
    return (json.data || []).map(h => ({
      symbol: h.trading_symbol,
      exchange: h.exchange || 'NSE',
      qty: h.quantity || 0,
      avgPrice: parseFloat(h.average_price || 0),
      ltp: parseFloat(h.last_price || 0),
      pnl: parseFloat(h.pnl || 0)
    }));
  }

  if (brokerId === 'ZERODHA') {
    const res = await fetch('https://api.kite.trade/portfolio/holdings', { signal: AbortSignal.timeout(6000), headers });
    const json = await res.json();
    if (!res.ok) throw new Error(json.message || `Zerodha holdings error (${res.status})`);
    return (json.data || []).map(h => ({
      symbol: h.tradingsymbol,
      exchange: h.exchange || 'NSE',
      qty: h.quantity || 0,
      avgPrice: parseFloat(h.average_price || 0),
      ltp: parseFloat(h.last_price || 0),
      pnl: parseFloat(h.pnl || 0)
    }));
  }

  if (brokerId === 'ANGELONE') {
    const res = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/portfolio/v1/getHolding', { signal: AbortSignal.timeout(6000), headers });
    const json = await res.json();
    if (!res.ok || json.status === false) throw new Error(json.message || `Angel One holdings error (${res.status})`);
    return (json.data || []).map(h => ({
      symbol: h.tradingsymbol,
      exchange: h.exchange || 'NSE',
      qty: h.quantity || 0,
      avgPrice: parseFloat(h.averageprice || 0),
      ltp: parseFloat(h.ltp || 0),
      pnl: parseFloat(h.profitandloss || 0)
    }));
  }

  return [];
}

async function placeBrokerOrder(brokerId, creds, order) {
  const headers = getBrokerHeaders(brokerId, creds);
  const cleanSymbol = (order.symbol || '').toUpperCase().replace(/\.(NS|BO|BSE)$/, '');
  const exchange = order.exchange === 'BSE' || (order.symbol || '').endsWith('.BO') ? 'BSE' : 'NSE';
  const side = (order.type || 'BUY').toUpperCase();
  const orderType = (order.orderCategory || 'MARKET').toUpperCase();
  const qty = Math.max(1, parseInt(order.qty, 10) || 1);
  const price = orderType === 'MARKET' ? 0 : parseFloat(order.price || 0);

  if (brokerId === 'ZERODHA') {
    const body = new URLSearchParams({
      tradingsymbol: cleanSymbol,
      exchange,
      transaction_type: side,
      order_type: orderType,
      quantity: String(qty),
      product: 'CNC',
      validity: 'DAY',
      ...(price > 0 ? { price: String(price) } : {})
    });
    const res = await fetch('https://api.kite.trade/orders/regular', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const json = await res.json();
    if (!res.ok || json.status === 'error') throw new Error(json.message || 'Zerodha order rejected');
    return { brokerOrderId: json.data?.order_id, raw: json.data };
  }

  if (brokerId === 'UPSTOX') {
    const res = await fetch('https://api.upstox.com/v2/order/place', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers,
      body: JSON.stringify({
        quantity: qty,
        product: 'D',
        validity: 'DAY',
        price,
        tag: 'finnexa',
        instrument_token: order.instrumentToken || `${exchange}_EQ|${cleanSymbol}`,
        order_type: orderType,
        transaction_type: side,
        disclosed_quantity: 0,
        trigger_price: 0,
        is_amo: false
      })
    });
    const json = await res.json();
    if (!res.ok || json.status === 'error') {
      throw new Error(json.errors?.[0]?.message || 'Upstox order rejected');
    }
    return { brokerOrderId: json.data?.order_id, raw: json.data };
  }

  if (brokerId === 'DHAN') {
    const res = await fetch('https://api.dhan.co/v2/orders', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers,
      body: JSON.stringify({
        dhanClientId: creds.clientId,
        transactionType: side,
        exchangeSegment: exchange === 'BSE' ? 'BSE_EQ' : 'NSE_EQ',
        productType: 'CNC',
        orderType,
        validity: 'DAY',
        securityId: order.securityId || cleanSymbol,
        tradingSymbol: cleanSymbol,
        quantity: qty,
        price
      })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.errorMessage || json.message || 'DhanHQ order rejected');
    return { brokerOrderId: json.orderId, raw: json };
  }

  if (brokerId === 'ANGELONE') {
    const res = await fetch('https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/placeOrder', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers,
      body: JSON.stringify({
        variety: 'NORMAL',
        tradingsymbol: `${cleanSymbol}-EQ`,
        symboltoken: order.symbolToken || '',
        transactiontype: side,
        exchange,
        ordertype: orderType,
        producttype: 'DELIVERY',
        duration: 'DAY',
        price: String(price),
        squareoff: '0',
        stoploss: '0',
        quantity: String(qty)
      })
    });
    const json = await res.json();
    if (!res.ok || json.status === false) throw new Error(json.message || 'Angel One order rejected');
    return { brokerOrderId: json.data?.orderid, raw: json.data };
  }

  throw new Error(`Live order placement not supported for broker ${brokerId}`);
}

async function createRazorpayOrder({ amountInr, receipt, userId = null }) {
  const keyId = process.env.RAZORPAY_KEY_ID !== undefined ? process.env.RAZORPAY_KEY_ID.trim() : RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET !== undefined ? process.env.RAZORPAY_KEY_SECRET.trim() : RAZORPAY_KEY_SECRET;
  const amountPaise = Math.round(parseFloat(amountInr) * 100);

  if (keyId && keySecret) {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      signal: AbortSignal.timeout(6000),
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: receipt || `rcpt_${Date.now()}`
      })
    });
    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.error?.description || `Razorpay order creation failed (${res.status})`);
    }
    const mode = keyId.startsWith('rzp_live_') ? 'RAZORPAY_LIVE' : 'RAZORPAY_TEST';
    recordRazorpayOrder({ orderId: json.id, userId, amountInr, mode });
    return {
      mode,
      keyId,
      order: json
    };
  }

  const order = {
    id: `order_sbx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    amount: amountPaise,
    currency: 'INR',
    receipt: receipt || `rcpt_${Date.now()}`,
    status: 'created'
  };
  recordRazorpayOrder({ orderId: order.id, userId, amountInr, mode: 'SANDBOX_SIMULATION' });

  return {
    mode: 'SANDBOX_SIMULATION',
    keyId: 'rzp_test_finnexa_sandbox',
    order
  };
}

function verifyRazorpaySignature({ razorpay_order_id, razorpay_payment_id, razorpay_signature }) {
  if (!razorpay_order_id || !razorpay_payment_id) {
    return false;
  }
  const keySecret = process.env.RAZORPAY_KEY_SECRET !== undefined ? process.env.RAZORPAY_KEY_SECRET.trim() : RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    // Fail closed in production; allow clearly-prefixed sandbox simulation orders in non-production only
    if (IS_PRODUCTION) return false;
    return String(razorpay_order_id).startsWith('order_sbx_');
  }
  if (!razorpay_signature) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex');
  return timingSafeHexEqual(expected, String(razorpay_signature));
}

module.exports = {
  SUPPORTED_BROKERS,
  fetchBrokerFunds,
  fetchBrokerHoldings,
  placeBrokerOrder,
  createRazorpayOrder,
  verifyRazorpaySignature,
  recordRazorpayOrder,
  getRazorpayOrder,
  markRazorpayOrderPaid,
  isRazorpayPaymentUsed
};
