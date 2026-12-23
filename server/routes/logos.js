const express = require('express');

const router = express.Router();

// Server-side allowlisted symbol -> official domain map (SSRF-safe: never proxies untrusted domains)
const SERVER_STOCK_DOMAINS = {
  // Energy, Oil & Gas, Utilities
  RELIANCE: 'ril.com', ONGC: 'ongcindia.com', BPCL: 'bharatpetroleum.in', IOC: 'iocl.com',
  HPCL: 'hindustanpetroleum.com', GAIL: 'gailonline.com', NTPC: 'ntpc.co.in', POWERGRID: 'powergrid.in',
  TATAPOWER: 'tatapower.com', ADANIGREEN: 'adanigreenenergy.com', ADANIPOWER: 'adanipower.com',
  ADANIENT: 'adani.com', ADANIPORTS: 'adaniports.com', ATGL: 'adanigas.com', COALINDIA: 'coalindia.in',
  NHPC: 'nhpcindia.com', SUZLON: 'suzlon.com', IREDA: 'ireda.in', IGL: 'iglonline.net',
  PETRONET: 'petronetlng.in', SJVN: 'sjvn.nic.in', TORNTPOWER: 'torrentpower.com',
  JSWENERGY: 'jsw.in', OIL: 'oil-india.com', MGL: 'mahanagargas.com',

  // IT & Telecom
  TCS: 'tcs.com', INFY: 'infosys.com', WIPRO: 'wipro.com', HCLTECH: 'hcltech.com',
  TECHM: 'techmahindra.com', LTIM: 'ltimindtree.com', PERSISTENT: 'persistent.com',
  COFORGE: 'coforge.com', MPHASIS: 'mphasis.com', OFSS: 'oracle.com', TATAELXSI: 'tataelxsi.com',
  LTTS: 'ltts.com', KPITTECH: 'kpit.com', BHARTIARTL: 'airtel.in', INDUSTOWER: 'industowers.com',
  IDEA: 'myvi.in', NAUKRI: 'infoedge.in', INDIAMART: 'indiamart.com', CYIENT: 'cyient.com',
  SONATSOFTW: 'sonata-software.com', TATACOMM: 'tatacommunications.com', BIRLASOFT: 'birlasoft.com',

  // Banking & Financial Services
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

  // Auto & EV
  TATAMOTORS: 'tatamotors.com', MARUTI: 'marutisuzuki.com', 'M&M': 'mahindra.com',
  'BAJAJ-AUTO': 'bajajauto.com', BAJAJ_AUTO: 'bajajauto.com', EICHERMOT: 'eichermotors.com',
  HEROMOTOCO: 'heromotocorp.com', TVSMOTOR: 'tvsmotor.com', ASHOKLEY: 'ashokleyland.com',
  BHARATFORG: 'bharatforge.com', MOTHERSON: 'motherson.com', BOSCHLTD: 'bosch.in',
  APOLLOTYRE: 'apollotyres.com', MRF: 'mrftyres.com', OLAELEC: 'olaelectric.com',
  BALKRISIND: 'bkt-tires.com', EXIDEIND: 'exideindustries.com', AMARAJABAT: 'amaraja.com',

  // FMCG & Consumer
  ITC: 'itcportal.com', HINDUNILVR: 'hul.co.in', NESTLEIND: 'nestle.in',
  BRITANNIA: 'britannia.co.in', TATACONSUM: 'tataconsumer.com', DABUR: 'dabur.com',
  MARICO: 'marico.com', GODREJCP: 'godrejcp.com', COLPAL: 'colgatepalmolive.co.in',
  VBL: 'varunbeverages.com', TITAN: 'titancompany.in', ASIANPAINT: 'asianpaints.com',
  BERGEPAINT: 'bergerpaints.com', PIDILITIND: 'pidilite.com', DMART: 'dmartindia.com',
  TRENT: 'trentlimited.com', HAVELLS: 'havells.com', VOLTAS: 'voltas.com',
  DIXON: 'dixoninfo.com', PAGEIND: 'jockey.in', ABFRL: 'abfrl.com',
  BLUESTARCO: 'bluestarindia.com', CROMPTON: 'crompton.co.in',

  // New-Age Tech, Quick Commerce & Travel
  ZOMATO: 'zomato.com', ETERNAL: 'eternal.com', SWIGGY: 'swiggy.com', PAYTM: 'paytm.com',
  NYKAA: 'nykaa.com', POLICYBZR: 'policybazaar.com', DELHIVERY: 'delhivery.com',
  IRCTC: 'irctc.co.in', INDIGO: 'goindigo.in', FIRSTCRY: 'firstcry.com',

  // Pharma & Healthcare
  SUNPHARMA: 'sunpharma.com', DRREDDY: 'drreddys.com', CIPLA: 'cipla.com',
  DIVISLAB: 'divislabs.com', LUPIN: 'lupin.com', AUROPHARMA: 'aurobindo.com',
  BIOCON: 'biocon.com', TORNTPHARM: 'torrentpharma.com', ZYDUSLIFE: 'zyduslife.com',
  APOLLOHOSP: 'apollohospitals.com', MAXHEALTH: 'maxhealthcare.in', FORTIS: 'fortishealthcare.com',
  ALKEM: 'alkemlabs.com', GLENMARK: 'glenmarkpharma.com', LAURUSLABS: 'lauruslabs.com',
  LALPATHLAB: 'lalpathlabs.com',

  // Infra, Defense, Railways, Metals & Cement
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

  // Additional NIFTY 500 & Popular Midcap Leaders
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

  // Indices
  'NIFTY 50': 'nseindia.com', 'NIFTY BANK': 'nseindia.com', SENSEX: 'bseindia.com'
};

const LOGO_CACHE = new Map(); // symbol -> { buffer, contentType, cachedAt, missing }
const MAX_CACHE = 1000;
const TTL_MS = 24 * 60 * 60 * 1000;

function normalizeSymbol(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/\.NS$|\.BO$/i, '')
    .trim();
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
    domains: SERVER_STOCK_DOMAINS
  });
});

router.get('/:symbol', async (req, res) => {
  const symbol = normalizeSymbol(req.params.symbol);
  if (!symbol || symbol.length > 32) {
    return res.status(400).json({ success: false, message: 'Invalid symbol.' });
  }

  const domain = SERVER_STOCK_DOMAINS[symbol];
  if (!domain) {
    return res.status(404).end();
  }

  const cached = LOGO_CACHE.get(symbol);
  if (cached && Date.now() - cached.cachedAt < TTL_MS) {
    if (cached.missing) return res.status(404).end();
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Logo-Cache', 'HIT');
    return res.send(cached.buffer);
  }

  const logoDevKey = (process.env.LOGO_DEV_KEY || process.env.VITE_LOGO_DEV_KEY || '').trim();
  const candidates = [];
  if (logoDevKey) {
    candidates.push(
      `https://img.logo.dev/${encodeURIComponent(domain)}?token=${encodeURIComponent(logoDevKey)}&size=128&format=png`
    );
  }
  // Primary: icon.horse (100% hit rate across TCS, SBIN, HAL, NTPC, RELIANCE, HDFCBANK where Google S2 404s)
  candidates.push(`https://icon.horse/icon/${encodeURIComponent(domain)}`);
  // Fallbacks: Google S2 HD + DuckDuckGo Icons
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
      // Skip empty/broken responses or huge files (>250KB)
      if (buffer.length < 150 || buffer.length > 256 * 1024) continue;

      setCache(symbol, { buffer, contentType, missing: false });
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
      res.setHeader('X-Logo-Cache', 'MISS');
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
module.exports.normalizeSymbol = normalizeSymbol;
