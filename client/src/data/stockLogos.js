/**
 * Curated symbol -> official corporate domain map for top Indian NSE/BSE stocks.
 * Covers NIFTY 50, NIFTY Next 50, Banking, IT, Auto, Pharma, FMCG, Energy,
 * Metals, Defense, Railways, Telecom, Finance, and New-Age Tech.
 * Any unlisted ticker gracefully falls back to the monogram <StockAvatar />.
 */
export const STOCK_DOMAINS = {
  // Oil, Gas, Energy & Conglomerates
  RELIANCE: 'ril.com',
  ONGC: 'ongcindia.com',
  BPCL: 'bharatpetroleum.in',
  IOC: 'iocl.com',
  HPCL: 'hindustanpetroleum.com',
  GAIL: 'gailonline.com',
  NTPC: 'ntpc.co.in',
  POWERGRID: 'powergrid.in',
  TATAPOWER: 'tatapower.com',
  ADANIGREEN: 'adanigreenenergy.com',
  ADANIPOWER: 'adanipower.com',
  ADANIENT: 'adani.com',
  ADANIPORTS: 'adaniports.com',
  ATGL: 'adanigas.com',
  COALINDIA: 'coalindia.in',
  NHPC: 'nhpcindia.com',
  SUZLON: 'suzlon.com',
  IREDA: 'ireda.in',
  IGL: 'iglonline.net',
  PETRONET: 'petronetlng.in',

  // Information Technology & Telecom
  TCS: 'tcs.com',
  INFY: 'infosys.com',
  WIPRO: 'wipro.com',
  HCLTECH: 'hcltech.com',
  TECHM: 'techmahindra.com',
  LTIM: 'ltimindtree.com',
  PERSISTENT: 'persistent.com',
  COFORGE: 'coforge.com',
  MPHASIS: 'mphasis.com',
  OFSS: 'oracle.com',
  TATAELXSI: 'tataelxsi.com',
  LTTS: 'ltts.com',
  KPITTECH: 'kpit.com',
  BHARTIARTL: 'airtel.in',
  INDUSTOWER: 'industowers.com',
  IDEA: 'myvi.in',
  NAUKRI: 'infoedge.in',
  INDIAMART: 'indiamart.com',

  // Banking & Financial Services
  HDFCBANK: 'hdfcbank.com',
  ICICIBANK: 'icicibank.com',
  SBIN: 'sbi.co.in',
  KOTAKBANK: 'kotak.com',
  AXISBANK: 'axisbank.com',
  INDUSINDBK: 'indusind.com',
  BANKBARODA: 'bankofbaroda.in',
  PNB: 'pnbindia.in',
  CANBK: 'canarabank.com',
  IDFCFIRSTB: 'idfcfirstbank.com',
  FEDERALBNK: 'federalbank.co.in',
  YESBANK: 'yesbank.in',
  BANDHANBNK: 'bandhanbank.com',
  AUBANK: 'aubank.in',
  UNIONBANK: 'unionbankofindia.co.in',
  BAJFINANCE: 'bajajfinserv.in',
  BAJAJFINSV: 'bajajfinserv.in',
  JIOFIN: 'jfs.in',
  CHOLAFIN: 'cholamandalam.com',
  SHRIRAMFIN: 'shriramfinance.in',
  MUTHOOTFIN: 'muthootfinance.com',
  SBICARD: 'sbicard.com',
  SBILIFE: 'sbilife.co.in',
  HDFCLIFE: 'hdfclife.com',
  ICICIPRULI: 'iciciprulife.com',
  ICICIGI: 'icicilombard.com',
  PFC: 'pfcindia.com',
  RECLTD: 'recindia.nic.in',
  HDFCAMC: 'hdfcfund.com',
  CDSL: 'cdslindia.com',
  BSE: 'bseindia.com',
  ANGELONE: 'angelone.in',
  MCX: 'mcxindia.com',

  // Automobile & EV
  TATAMOTORS: 'tatamotors.com',
  MARUTI: 'marutisuzuki.com',
  'M&M': 'mahindra.com',
  BAJAJ_AUTO: 'bajajauto.com',
  'BAJAJ-AUTO': 'bajajauto.com',
  EICHERMOT: 'eichermotors.com',
  HEROMOTOCO: 'heromotocorp.com',
  TVSMOTOR: 'tvsmotor.com',
  ASHOKLEY: 'ashokleyland.com',
  BHARATFORG: 'bharatforge.com',
  MOTHERSON: 'motherson.com',
  BOSCHLTD: 'bosch.in',
  APOLLOTYRE: 'apollotyres.com',
  MRF: 'mrftyres.com',
  OLAELEC: 'olaelectric.com',

  // FMCG & Consumer Retail
  ITC: 'itcportal.com',
  HINDUNILVR: 'hul.co.in',
  NESTLEIND: 'nestle.in',
  BRITANNIA: 'britannia.co.in',
  TATACONSUM: 'tataconsumer.com',
  DABUR: 'dabur.com',
  MARICO: 'marico.com',
  GODREJCP: 'godrejcp.com',
  COLPAL: 'colgatepalmolive.co.in',
  VBL: 'varunbeverages.com',
  TITAN: 'titancompany.in',
  ASIANPAINT: 'asianpaints.com',
  BERGEPAINT: 'bergerpaints.com',
  PIDILITIND: 'pidilite.com',
  DMART: 'dmartindia.com',
  TRENT: 'trentlimited.com',
  HAVELLS: 'havells.com',
  VOLTAS: 'voltas.com',
  DIXON: 'dixoninfo.com',
  PAGEIND: 'jockey.in',

  // New-Age Tech, Quick Commerce & Travel
  ZOMATO: 'zomato.com',
  ETERNAL: 'eternal.com',
  SWIGGY: 'swiggy.com',
  PAYTM: 'paytm.com',
  NYKAA: 'nykaa.com',
  POLICYBZR: 'policybazaar.com',
  DELHIVERY: 'delhivery.com',
  IRCTC: 'irctc.co.in',
  INDIGO: 'goindigo.in',

  // Pharma & Healthcare
  SUNPHARMA: 'sunpharma.com',
  DRREDDY: 'drreddys.com',
  CIPLA: 'cipla.com',
  DIVISLAB: 'divislabs.com',
  LUPIN: 'lupin.com',
  AUROPHARMA: 'aurobindo.com',
  BIOCON: 'biocon.com',
  TORNTPHARM: 'torrentpharma.com',
  ZYDUSLIFE: 'zyduslife.com',
  APOLLOHOSP: 'apollohospitals.com',
  MAXHEALTH: 'maxhealthcare.in',
  FORTIS: 'fortishealthcare.com',

  // Infra, Capital Goods, Defense, Railways & Metals
  LT: 'larsentoubro.com',
  HAL: 'hal-india.co.in',
  BEL: 'bel-india.in',
  MAZDOCK: 'mazagondock.in',
  COCHINSHIP: 'cochinshipyard.in',
  BHEL: 'bhel.com',
  SIEMENS: 'siemens.com',
  ABB: 'abb.com',
  CUMMINSIND: 'cummins.com',
  IRFC: 'irfc.co.in',
  RVNL: 'rvnl.org',
  TATASTEEL: 'tatasteel.com',
  JSWSTEEL: 'jsw.in',
  HINDALCO: 'hindalco.com',
  VEDL: 'vedantalimited.com',
  JINDALSTEL: 'jindalsteelpower.com',
  NMDC: 'nmdc.co.in',
  ULTRACEMCO: 'ultratechcement.com',
  AMBUJACEM: 'ambujacement.com',
  SHREECEM: 'shreecement.com',
  GRASIM: 'grasim.com',
  DLF: 'dlf.in',
  GODREJPROP: 'godrejproperties.com',
  OBEROIRLTY: 'oberoirealty.com',
  POLYCAB: 'polycab.com',
  PIIND: 'piindustries.com',
  UPL: 'upl-ltd.com',
  SRF: 'srf.com',

  // Additional NIFTY 500 Leaders
  SJVN: 'sjvn.nic.in',
  TORNTPOWER: 'torrentpower.com',
  JSWENERGY: 'jsw.in',
  OIL: 'oil-india.com',
  MGL: 'mahanagargas.com',
  CYIENT: 'cyient.com',
  SONATSOFTW: 'sonata-software.com',
  TATACOMM: 'tatacommunications.com',
  BIRLASOFT: 'birlasoft.com',
  INDIANB: 'indianbank.in',
  BANKINDIA: 'bankofindia.co.in',
  IOB: 'iob.in',
  UCOBANK: 'ucobank.com',
  RBLBANK: 'rblbank.com',
  LTF: 'ltfs.com',
  MANAPPURAM: 'manappuram.com',
  LICHSGFIN: 'lichousing.com',
  LICI: 'licindia.in',
  MAXFINSERV: 'maxfinancialservices.com',
  MFSL: 'maxfinancialservices.com',
  BALKRISIND: 'bkt-tires.com',
  EXIDEIND: 'exideindustries.com',
  AMARAJABAT: 'amaraja.com',
  ABFRL: 'abfrl.com',
  BLUESTARCO: 'bluestarindia.com',
  CROMPTON: 'crompton.co.in',
  FIRSTCRY: 'firstcry.com',
  ALKEM: 'alkemlabs.com',
  GLENMARK: 'glenmarkpharma.com',
  LAURUSLABS: 'lauruslabs.com',
  LALPATHLAB: 'lalpathlabs.com',
  GMRINFRA: 'gmrgroup.in',
  INDHOTEL: 'ihcltata.com',
  CONCOR: 'concorindia.co.in',

  // Indices / Exchange Markers
  'NIFTY 50': 'nseindia.com',
  'NIFTY BANK': 'nseindia.com',
  SENSEX: 'bseindia.com'
};

export function normalizeLogoSymbol(symbol) {
  return String(symbol || '')
    .toUpperCase()
    .replace(/\.NS$|\.BO$/i, '')
    .trim();
}

export function getStockDomain(symbol) {
  const key = normalizeLogoSymbol(symbol);
  return STOCK_DOMAINS[key] || null;
}

/**
 * Returns the best available logo URL for an Indian stock symbol,
 * or null if not in the curated domain map (triggers <StockAvatar /> monogram fallback).
 */
export function getStockLogoUrl(symbol) {
  const domain = getStockDomain(symbol);
  if (!domain) return null;

  const logoDevKey =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_LOGO_DEV_KEY
      ? String(import.meta.env.VITE_LOGO_DEV_KEY).trim()
      : '';

  if (logoDevKey) {
    return `https://img.logo.dev/${domain}?token=${encodeURIComponent(logoDevKey)}&size=128&format=png`;
  }
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}
