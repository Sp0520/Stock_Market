const express = require('express');
const NSE_EQUITY_MASTER = require('../data/nseEquityMaster.json');
const BSE_EQUITY_MASTER = require('../data/bseEquityMaster.json');

const router = express.Router();

// Tier 1: Curated allowlisted symbol -> official domain map (300+ major Indian stocks, instant & exact)
const SERVER_STOCK_DOMAINS = {
  RELIANCE: 'ril.com', ONGC: 'ongcindia.com', BPCL: 'bharatpetroleum.in', IOC: 'iocl.com',
  HPCL: 'hindustanpetroleum.com', GAIL: 'gailonline.com', NTPC: 'ntpc.co.in', POWERGRID: 'powergrid.in',
  TATAPOWER: 'tatapower.com', ADANIGREEN: 'adanigreenenergy.com', ADANIPOWER: 'adanipower.com',
  ADANIENT: 'adani.com', ADANIPORTS: 'adaniports.com', ATGL: 'adanigas.com', COALINDIA: 'coalindia.in',
  NHPC: 'nhpcindia.com', SUZLON: 'suzlon.com', IREDA: 'ireda.in', IGL: 'iglonline.net',
  PETRONET: 'petronetlng.in', SJVN: 'sjvn.nic.in', TORNTPOWER: 'torrentpower.com',
  JSWENERGY: 'jsw.in', OIL: 'oil-india.com', MGL: 'mahanagargas.com',

  TCS: 'tcs.com', INFY: 'infosys.com', WIPRO: 'wipro.com', HCLTECH: 'hcltech.com',
  TECHM: 'techmahindra.com', LTIM: 'ltimindtree.com', PERSISTENT: 'persistent.com',
  COFORGE: 'coforge.com', MPHASIS: 'mphasis.com', OFSS: 'oracle.com', TATAELXSI: 'tataelxsi.com',
  LTTS: 'ltts.com', KPITTECH: 'kpit.com', BHARTIARTL: 'airtel.in', INDUSTOWER: 'industowers.com',
  IDEA: 'myvi.in', NAUKRI: 'infoedge.in', INDIAMART: 'indiamart.com', CYIENT: 'cyient.com',
  SONATSOFTW: 'sonata-software.com', TATACOMM: 'tatacommunications.com', BIRLASOFT: 'birlasoft.com',

  HDFCBANK: 'hdfcbank.com', ICICIBANK: 'icicibank.com', SBIN: 'sbi.co.in', KOTAKBANK: 'kotak.com',
  AXISBANK: 'axisbank.com', INDUSINDBK: 'indusind.com', BANKBARODA: 'bankofbaroda.in',
  PNB: 'pnbindia.in', CANBK: 'canarabank.com', IDFCFIRSTB: 'idfcfirstbank.com',
  FEDERALBNK: 'federalbank.co.in', YESBANK: 'yesbank.in', BANDHANBNK: 'bandhanbank.com',
  AUBANK: 'aubank.in', UNIONBANK: 'unionbankofindia.co.in', INDIANB: 'indianbank.in',
  BANKINDIA: 'bankofindia.co.in', IOB: 'iob.in', UCOBANK: 'ucobank.com', RBLBANK: 'rblbank.com',
  BAJFINANCE: 'bajajfinserv.in', BAJAJFINSV: 'bajajfinserv.in', JIOFIN: 'jfs.in',
  CHOLAFIN: 'cholamandalam.com', SHRIRAMFIN: 'shriramfinance.in', MUTHOOTFIN: 'muthootfinance.com',
  SBICARD: 'sbicard.com', SBILIFE: 'sbilife.co.in', HDFCLIFE: 'hdfclife.com',
  ICICIPRULI: 'iciciprulife.com', ICICIGI: 'icicilombard.com', PFC: 'pfcindia.com',
  RECLTD: 'recindia.nic.in', HDFCAMC: 'hdfcfund.com', CDSL: 'cdslindia.com',
  BSE: 'bseindia.com', ANGELONE: 'angelone.in', MCX: 'mcxindia.com', LTF: 'ltfs.com',
  MANAPPURAM: 'manappuram.com', LICHSGFIN: 'lichousing.com', LICI: 'licindia.in',
  MAXFINSERV: 'maxfinancialservices.com', MFSL: 'maxfinancialservices.com',

  TATAMOTORS: 'tatamotors.com', MARUTI: 'marutisuzuki.com', 'M&M': 'mahindra.com',
  'BAJAJ-AUTO': 'bajajauto.com', BAJAJ_AUTO: 'bajajauto.com', EICHERMOT: 'eichermotors.com',
  HEROMOTOCO: 'heromotocorp.com', TVSMOTOR: 'tvsmotor.com', ASHOKLEY: 'ashokleyland.com',
  BHARATFORG: 'bharatforge.com', MOTHERSON: 'motherson.com', BOSCHLTD: 'bosch.in',
  APOLLOTYRE: 'apollotyres.com', MRF: 'mrftyres.com', OLAELEC: 'olaelectric.com',
  BALKRISIND: 'bkt-tires.com', EXIDEIND: 'exideindustries.com', AMARAJABAT: 'amararaja.com',

  ITC: 'itcportal.com', HINDUNILVR: 'hul.co.in', NESTLEIND: 'nestle.in',
  BRITANNIA: 'britannia.co.in', TATACONSUM: 'tataconsumer.com', DABUR: 'dabur.com',
  MARICO: 'marico.com', GODREJCP: 'godrejcp.com', COLPAL: 'colgatepalmolive.co.in',
  VBL: 'varunbeverages.com', TITAN: 'titancompany.in', ASIANPAINT: 'asianpaints.com',
  BERGEPAINT: 'bergerpaints.com', PIDILITIND: 'pidilite.com', DMART: 'dmartindia.com',
  TRENT: 'trentlimited.com', HAVELLS: 'havells.com', VOLTAS: 'voltas.com',
  DIXON: 'dixoninfo.com', PAGEIND: 'jockey.in', ABFRL: 'abfrl.com',
  BLUESTARCO: 'bluestarindia.com', CROMPTON: 'crompton.co.in',

  ZOMATO: 'zomato.com', ETERNAL: 'eternal.com', SWIGGY: 'swiggy.com', PAYTM: 'paytm.com',
  NYKAA: 'nykaa.com', POLICYBZR: 'policybazaar.com', DELHIVERY: 'delhivery.com',
  IRCTC: 'irctc.co.in', INDIGO: 'goindigo.in', FIRSTCRY: 'firstcry.com',

  SUNPHARMA: 'sunpharma.com', DRREDDY: 'drreddys.com', CIPLA: 'cipla.com',
  DIVISLAB: 'divislabs.com', LUPIN: 'lupin.com', AUROPHARMA: 'aurobindo.com',
  BIOCON: 'biocon.com', TORNTPHARM: 'torrentpharma.com', ZYDUSLIFE: 'zyduslife.com',
  APOLLOHOSP: 'apollohospitals.com', MAXHEALTH: 'maxhealthcare.in', FORTIS: 'fortishealthcare.com',
  ALKEM: 'alkemlabs.com', GLENMARK: 'glenmarkpharma.com', LAURUSLABS: 'lauruslabs.com',
  LALPATHLAB: 'lalpathlabs.com',

  LT: 'larsentoubro.com', HAL: 'hal-india.co.in', BEL: 'bel-india.in',
  MAZDOCK: 'mazagondock.in', COCHINSHIP: 'cochinshipyard.in', BHEL: 'bhel.com',
  SIEMENS: 'siemens.com', ABB: 'abb.com', CUMMINSIND: 'cummins.com',
  IRFC: 'irfc.co.in', RVNL: 'rvnl.org', TATASTEEL: 'tatasteel.com', JSWSTEEL: 'jsw.in',
  HINDALCO: 'hindalco.com', VEDL: 'vedantalimited.com', JINDALSTEL: 'jindalsteelpower.com',
  NMDC: 'nmdc.co.in', ULTRACEMCO: 'ultratechcement.com', AMBUJACEM: 'ambujacement.com',
  SHREECEM: 'shreecement.com', GRASIM: 'grasim.com', DLF: 'dlf.in',
  GODREJPROP: 'godrejproperties.com', OBEROIRLTY: 'oberoirealty.com', POLYCAB: 'polycab.com',
  PIIND: 'piindustries.com', UPL: 'upl-ltd.com', SRF: 'srf.com',
  GMRINFRA: 'gmrgroup.in', INDHOTEL: 'ihcltata.com', CONCOR: 'concorindia.co.in',

  ASTRAL: 'astralpipes.com', SUPREMEIND: 'supreme.co.in', KEI: 'kei-ind.com', RRKABEL: 'rrkabel.com',
  KAYNES: 'kaynestechnology.co.in', SYRMA: 'syrmasgs.com', TEJASNET: 'tejasnetworks.com', HFCL: 'hfcl.com',
  RAILTEL: 'railtelindia.com', NBCC: 'nbccindia.in', NCC: 'ncclimited.com', IRB: 'irb.co.in',
  HUDCO: 'hudco.org.in', BDL: 'bdl-india.in', GRSE: 'grse.in', MIDHANI: 'midhani-india.in',
  SOLARINDS: 'solargroup.com', TIINDIA: 'tiindia.com', UNOMINDA: 'unominda.com', ENDURANCE: 'endurancegroup.com',
  SONACOMS: 'sonacomstar.com', ESCORTS: 'escortsgroup.com', CEATLTD: 'ceat.com', JKTYRE: 'jktyre.com',
  IDBI: 'idbibank.in', CENTRALBK: 'centralbankofindia.co.in', MAHABANK: 'bankofmaharashtra.in',
  PSB: 'punjabandsindbank.co.in', KARURVYSYA: 'kvb.co.in', CUB: 'cityunionbank.com', IIFL: 'iifl.com',
  POONAWALLA: 'poonawallafincorp.com', ABCAPITAL: 'adityabirlacapital.com', MSUMI: 'motherson.com',
  TATAINVEST: 'tatainvestment.com', TATATECH: 'tatatechnologies.com', IDEAFORGE: 'ideaforgetech.com',
  MAPMYINDIA: 'mapmyindia.com', JUSTDIAL: 'justdial.com', PVRINOX: 'pvrcinemas.com', SUNTV: 'suntv.in',
  ZEEL: 'zee.com', DEVYANI: 'dil-rjcorp.com', JUBLFOOD: 'jubilantfoodworks.com', WESTLIFE: 'mcdonaldsindia.com',
  BATAINDIA: 'bata.in', RELAXO: 'relaxofootwear.com', KALYANKJIL: 'kalyanjewellers.net',
  METROBRAND: 'metrobrands.com', WHIRLPOOL: 'whirlpoolindia.com', AMBER: 'ambergroupindia.com',
  SYNGENE: 'syngeneintl.com', GRANULES: 'granulesindia.com', NATCOPHARM: 'natcopharma.co.in',
  IPCALAB: 'ipcalabs.com', AJANTPHARM: 'ajantapharma.com', GLAND: 'glandpharma.com',
  DEEPAKNTR: 'godeepak.com', AARTIIND: 'aarti-industries.com', ATUL: 'atul.co.in',
  NAVINFLUOR: 'navinfluorine.in', TATACHEM: 'tatachemicals.com', COROMANDEL: 'coromandel.biz',
  CHAMBLFERT: 'chambalfertilisers.com', BALRAMCHIN: 'chini.com', DALBHARAT: 'dalmiacement.com',
  RAMCOCEM: 'ramcocements.in', JKCEMENT: 'jkcement.com', PRESTIGE: 'prestigeconstructions.com',
  BRIGADE: 'brigadegroup.com', PHOENIXLTD: 'thephoenixmills.com', LODHA: 'lodhagroup.in',
  MACROTECH: 'lodhagroup.in', SAIL: 'sail.co.in', NATIONALUM: 'nalcoindia.com',
  HINDCOPPER: 'hindustancopper.com', HINDZINC: 'hzlindia.com', APLAPOLLO: 'aplapollo.com',
  RATNAMANI: 'ratnamani.com', CAMS: 'camsonline.com', KFINTECH: 'kfintech.com', NUVAMA: 'nuvama.com',
  'NAM-INDIA': 'mf.nipponindiaim.com', UTIAMC: 'utimf.com', GICRE: 'gicre.in', NIACL: 'newindia.co.in',
  STARHEALTH: 'starhealth.in', MEDANTA: 'medanta.org', KIMS: 'kimshospitals.com',
  NH: 'narayanahealth.org', ASTERDM: 'asterdmhealthcare.com', TITAGARH: 'titagarh.in',
  JWL: 'jupiterwagons.com', TRITURBINE: 'triveniturbines.com', THERMAX: 'thermaxglobal.com',
  CGPOWER: 'cgglobal.com', INOXWIND: 'inoxwind.com', SWANENERGY: 'swan.co.in',
  GSPL: 'gujaratgas.com', GUJGASLTD: 'gujaratgas.com', AEGISLOG: 'aegisindia.com',
  CASTROLIND: 'castrol.co.in', ADANIWILMAR: 'adaniwilmar.com', AWL: 'adaniwilmar.com',
  RADICO: 'radicokhaitan.com', UNITDSPR: 'diageoindia.com', UBL: 'unitedbreweries.com',
  EMAMILTD: 'emamiltd.in', GODREJIND: 'godrejinds.com', ITCHOTELS: 'itchotels.com',
  EIHOTEL: 'oberoihotels.com', LEMONTREE: 'lemontreehotels.com', CHALET: 'chalethotels.com',
  BLUEDART: 'bluedart.com', TCIEXP: 'tciexpress.in', ALLCARGO: 'allcargologistics.com',
  VRLOGISTICS: 'vrllogistics.com', SPICEJET: 'spicejet.com', RITES: 'rites.com', IRCON: 'ircon.org',
  ENGINERSIN: 'engineersindia.com', KNRCON: 'knrcl.com', PNCINFRA: 'pncinfratech.com',
  WELCORP: 'welspuncorp.com', WELSPUNLIV: 'welspunliving.com', TRIDENT: 'tridentindia.com',
  RAYMOND: 'raymond.in', ARVIND: 'arvind.com', KPRMILL: 'kprmilllimited.com', VTL: 'vardhman.com',
  CENTURYTEX: 'centurytextind.com', DATAPATTNS: 'datapatternsindia.com', MTARTECH: 'mtar.in',
  PARAS: 'parasdefence.com', APOLLOMICRO: 'apollo-micro.com', ZENTEC: 'zentechnologies.com',
  '20MICRONS': '20microns.com', '3MINDIA': '3mindia.in', AARTIDRUGS: 'aartidrugs.co.in',
  ACC: 'acclimited.com', ALEMBICLTD: 'alembicpharmaceuticals.com',
  GLAXO: 'gsk.com', ABBOTINDIA: 'abbott.co.in',

  'NIFTY 50': 'nseindia.com', 'NIFTY BANK': 'nseindia.com', SENSEX: 'bseindia.com'
};

// Build lookup map of ALL unique listed NSE/BSE companies (5,416 unique symbols across 7,948 exchange listings)
// Also index BSE scrip codes (item.c) so numeric BSE lookups resolve cleanly.
const MASTER_NAME_MAP = new Map();
for (const item of NSE_EQUITY_MASTER) {
  if (item?.s && item?.n) MASTER_NAME_MAP.set(String(item.s).toUpperCase().trim(), String(item.n).trim());
}
for (const item of BSE_EQUITY_MASTER) {
  const key = String(item?.s || '').toUpperCase().trim();
  const name = String(item?.n || '').trim();
  if (key && name && !MASTER_NAME_MAP.has(key)) MASTER_NAME_MAP.set(key, name);
  const code = String(item?.c || '').trim();
  if (code && name && !MASTER_NAME_MAP.has(code)) MASTER_NAME_MAP.set(code, name);
}

const DOMAIN_CACHE = new Map(); // symbol -> domain | null (dynamic discovery cache)
const LOGO_CACHE = new Map(); // symbol -> { buffer, contentType, cachedAt, missing }
const MAX_CACHE = 2500;
const TTL_MS = 24 * 60 * 60 * 1000;
const SAFE_DOMAIN_RE = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,12}$/i;

function normalizeSymbol(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/\.NS$|\.BO$/i, '')
    .trim();
}

function cleanCompanyQuery(name) {
  return String(name || '')
    .replace(/\b(limited|ltd\.?|private|pvt\.?|public|india|inc\.?|corp\.?|corporation|enterprises?|holdings?)\b/gi, ' ')
    .replace(/[().,&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestCompanyDomain(companyName, suggestions = []) {
  if (!Array.isArray(suggestions) || !suggestions.length) return null;
  const targetFull = String(companyName || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const targetTokens = cleanCompanyQuery(companyName).toLowerCase().split(' ').filter((w) => w.length >= 2);
  if (!targetTokens.length) return null;

  let bestDomain = null;
  let bestScore = -1;

  for (const s of suggestions) {
    const dom = String(s?.domain || '').toLowerCase().trim();
    if (!dom || !SAFE_DOMAIN_RE.test(dom)) continue;
    const candName = String(s?.name || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

    let score = 0;
    if (candName === targetFull) score += 100;
    if (candName.startsWith(targetTokens[0])) score += 30;
    for (const tok of targetTokens) {
      if (candName.includes(tok)) score += 15;
      if (dom.replace(/[^a-z0-9]/g, '').includes(tok)) score += 20;
    }
    if (dom.endsWith('.com')) score += 6;
    else if (dom.endsWith('.in') || dom.endsWith('.co.in')) score += 8;
    // Penalize unrelated random domains (e.g. .io / .de when name doesn't match)
    if (!targetTokens.every((t) => candName.includes(t) || dom.includes(t))) score -= 25;
    // Penalize mismatched domains that share none of the primary brand word (e.g. Clearbit bad records)
    const domClean = dom.replace(/[^a-z0-9]/g, '');
    if (targetTokens[0].length >= 4 && !domClean.includes(targetTokens[0].slice(0, 4))) {
      score -= 35;
    }

    if (score > bestScore && score >= 25) {
      bestScore = score;
      bestDomain = dom;
    }
  }
  return bestDomain;
}

function buildDiscoveryQueries(officialName, symbol) {
  const cleaned = cleanCompanyQuery(officialName);
  const words = cleaned.split(' ').filter(Boolean);
  const queries = [];
  const pushUnique = (q) => {
    const t = String(q || '').trim();
    if (t.length >= 3 && !queries.includes(t)) queries.push(t);
  };
  pushUnique(cleaned);
  if (words.length >= 3) pushUnique(words.slice(0, 2).join(' '));
  if (words.length >= 2 && words[0].length >= 4) pushUnique(words[0]);
  if (!queries.length) pushUnique(symbol);
  return queries;
}

async function discoverDomainForListedStock(symbol) {
  if (SERVER_STOCK_DOMAINS[symbol]) return SERVER_STOCK_DOMAINS[symbol];
  if (DOMAIN_CACHE.has(symbol)) return DOMAIN_CACHE.get(symbol);

  const officialName = MASTER_NAME_MAP.get(symbol);
  if (!officialName) return null; // Not a real listed company -> SSRF-safe 404

  const queries = buildDiscoveryQueries(officialName, symbol);
  let sawValidResponse = false;

  for (const query of queries) {
    try {
      const res = await fetch(
        `https://autocomplete.clearbit.com/v1/companies/suggest?query=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (!res.ok) continue;
      sawValidResponse = true;
      const suggestions = await res.json();
      const picked = pickBestCompanyDomain(officialName, suggestions);
      if (picked) {
        DOMAIN_CACHE.set(symbol, picked);
        return picked;
      }
    } catch {
      // Try next query or leave uncached on transient network/timeout errors
    }
  }

  if (sawValidResponse) DOMAIN_CACHE.set(symbol, null);
  return null;
}

function setCache(key, value) {
  if (LOGO_CACHE.size >= MAX_CACHE) {
    const firstKey = LOGO_CACHE.keys().next().value;
    LOGO_CACHE.delete(firstKey);
  }
  LOGO_CACHE.set(key, { ...value, cachedAt: Date.now() });
}

router.get('/domains', (req, res) => {
  res.json({
    success: true,
    count: Object.keys(SERVER_STOCK_DOMAINS).length,
    totalListedCovered: MASTER_NAME_MAP.size,
    domains: SERVER_STOCK_DOMAINS
  });
});

router.get('/:symbol', async (req, res) => {
  const symbol = normalizeSymbol(req.params.symbol);
  if (!symbol || symbol.length > 32) {
    return res.status(400).json({ success: false, message: 'Invalid symbol.' });
  }

  // Must exist in curated allowlist OR in the 7,948 NSE/BSE equity master list
  if (!SERVER_STOCK_DOMAINS[symbol] && !MASTER_NAME_MAP.has(symbol)) {
    return res.status(404).end();
  }

  const cached = LOGO_CACHE.get(symbol);
  if (cached && Date.now() - cached.cachedAt < TTL_MS) {
    if (cached.missing) return res.status(404).end();
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Logo-Cache', 'HIT');
    return res.send(cached.buffer);
  }

  const domain = await discoverDomainForListedStock(symbol);
  if (!domain) {
    setCache(symbol, { missing: true });
    return res.status(404).end();
  }

  const logoDevKey = (process.env.LOGO_DEV_KEY || process.env.VITE_LOGO_DEV_KEY || '').trim();
  const candidates = [];
  if (logoDevKey) {
    candidates.push(
      `https://img.logo.dev/${encodeURIComponent(domain)}?token=${encodeURIComponent(logoDevKey)}&size=128&format=png`
    );
  }
  candidates.push(`https://icon.horse/icon/${encodeURIComponent(domain)}`);
  candidates.push(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`);
  candidates.push(`https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`);

  for (const url of candidates) {
    try {
      const upstream = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
        headers: { 'User-Agent': 'FinNexa-LogoProxy/1.0' }
      });
      if (!upstream.ok) continue;
      const rawType = (upstream.headers.get('content-type') || 'image/png').split(';')[0].trim().toLowerCase();
      const contentType = rawType.startsWith('image/') ? rawType : 'image/png';
      const arrayBuf = await upstream.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.length < 150 || buffer.length > 256 * 1024) continue;

      setCache(symbol, { buffer, contentType, missing: false });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      res.setHeader('X-Logo-Cache', 'MISS');
      res.setHeader('X-Logo-Domain', domain);
      return res.send(buffer);
    } catch {
      // try next candidate
    }
  }

  setCache(symbol, { missing: true });
  return res.status(404).end();
});

module.exports = router;
module.exports.SERVER_STOCK_DOMAINS = SERVER_STOCK_DOMAINS;
module.exports.MASTER_NAME_MAP = MASTER_NAME_MAP;
module.exports.normalizeSymbol = normalizeSymbol;
module.exports.pickBestCompanyDomain = pickBestCompanyDomain;
