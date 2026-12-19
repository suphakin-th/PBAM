import { useState, useEffect, useMemo, useCallback, useRef } from "react";

const SK = "life-planner-v3";
const SCB_P = 144.5;
const SCB_D = 11.28;

// ===== STOCK MARKET API ABSTRACTION =====
// Designed to be provider-agnostic. Add new providers here.
const API_PROVIDERS = {
  itick: {
    label: "iTick ⭐",
    docs: "https://docs.itick.org/en/rest-api/stocks/stock-ticks",
    signup: "https://itick.org",
    hint: "แนะนำ! Free unlimited. สมัคร 30 วิ ได้ token ฟรี ไม่ต้องบัตรเครดิต",
    keyRequired: true,
    keyLabel: "Token (สมัครฟรีที่ itick.org)",
    // Include token in URL so it works through CORS proxy (proxy strips headers)
    buildUrl: (sym, key) =>
      `https://api.itick.org/stock/tick?region=TH&code=${sym}&token=${encodeURIComponent(key)}`,
    parse: (json) => {
      const d = json?.data;
      if (!d) return null;
      // iTick returns: ld=last price, c=close, v=volume, t=timestamp
      const price = d.ld || d.c;
      return price ? { price, vol: d.v, date: d.t ? new Date(d.t).toISOString().slice(0,10) : null } : null;
    },
  },
  twelvedata: {
    label: "Twelve Data",
    docs: "https://twelvedata.com/docs",
    signup: "https://twelvedata.com/register",
    hint: "Free: 800 req/วัน. exchange=SET",
    keyRequired: true,
    keyLabel: "API Key",
    buildUrl: (sym, key) =>
      `https://api.twelvedata.com/quote?symbol=${sym}&exchange=SET&apikey=${encodeURIComponent(key)}`,
    parse: (json) =>
      json?.close ? { price: +json.close, open: +json.open, high: +json.high, low: +json.low, vol: +json.volume } : null,
  },
  alphavantage: {
    label: "Alpha Vantage",
    docs: "https://www.alphavantage.co/documentation/",
    signup: "https://www.alphavantage.co/support/#api-key",
    hint: "Free: 25 req/วัน. symbol=SCB.BK",
    keyRequired: true,
    keyLabel: "API Key",
    buildUrl: (sym, key) =>
      `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${sym}.BK&apikey=${encodeURIComponent(key)}`,
    parse: (json) => {
      const q = json?.["Global Quote"];
      return q ? { price: +q["05. price"], open: +q["02. open"], high: +q["03. high"], low: +q["04. low"], vol: +q["06. volume"] } : null;
    },
  },
  fcsapi: {
    label: "FCS API",
    docs: "https://fcsapi.com/document/stock-api",
    signup: "https://fcsapi.com/register",
    hint: "Free: 500 req/เดือน. 50+ ตลาด",
    keyRequired: true,
    keyLabel: "Access Key",
    buildUrl: (sym, key) =>
      `https://api-v4.fcsapi.com/stock/latest?symbol=SET:${sym}&access_key=${encodeURIComponent(key)}`,
    parse: (json) => {
      const d = json?.response?.[0];
      return d ? { price: +d.c, open: +d.o, high: +d.h, low: +d.l, vol: +d.v } : null;
    },
  },
  marketstack: {
    label: "Marketstack",
    docs: "https://marketstack.com/documentation",
    signup: "https://marketstack.com/signup/free",
    hint: "Free: 100 req/เดือน. symbol=SCB.XBKK",
    keyRequired: true,
    keyLabel: "Access Key",
    buildUrl: (sym, key) =>
      `http://api.marketstack.com/v1/eod/latest?access_key=${encodeURIComponent(key)}&symbols=${sym}.XBKK`,
    parse: (json) => {
      const d = json?.data?.[0];
      return d ? { price: d.close, open: d.open, high: d.high, low: d.low, vol: d.volume, date: d.date?.slice(0,10) } : null;
    },
  },
  custom: {
    label: "Custom API",
    docs: "",
    hint: "URL template: ใช้ {symbol} และ {key} เป็น placeholder",
    keyRequired: false,
    keyLabel: "API Key (ถ้ามี)",
    buildUrl: (sym, key, base) =>
      (base || "").replace(/\{symbol\}/g, sym).replace(/\{key\}/g, encodeURIComponent(key || "")),
    parse: (json) => {
      if (json?.price) return { price: +json.price };
      if (json?.data?.ld) return { price: +json.data.ld };
      if (json?.data?.[0]?.close) return { price: +json.data[0].close };
      if (json?.["Global Quote"]?.["05. price"]) return { price: +json["Global Quote"]["05. price"] };
      if (json?.response?.[0]?.c) return { price: +json.response[0].c };
      return null;
    },
  },
};

// Fetch single stock price via configured provider
// CORS proxies for browser-based fetching (artifacts can't call APIs directly due to CORS)
const CORS_PROXIES = [
  (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
];

async function fetchStockPrice(symbol, provider, apiKey, customBaseUrl) {
  const prov = API_PROVIDERS[provider];
  if (!prov) return { ok: false, error: "ไม่มี provider" };
  if (prov.keyRequired !== false && !apiKey) return { ok: false, error: "ไม่มี API key" };
  
  const directUrl = prov.buildUrl(symbol, (apiKey || "").trim(), customBaseUrl);
  
  // Build headers if provider needs them
  let hdrs = undefined;
  if (prov.headers && apiKey) {
    const h = prov.headers(apiKey.trim());
    hdrs = {};
    for (const [k, v] of Object.entries(h)) hdrs[k] = String(v).replace(/[^\x20-\x7E]/g, "");
  }

  // Try direct first, then CORS proxies
  const attempts = [
    { url: directUrl, useHeaders: true },
    ...CORS_PROXIES.map(proxy => ({ url: proxy(directUrl), useHeaders: false })),
  ];

  for (const attempt of attempts) {
    try {
      const opts = {};
      // CORS proxies strip custom headers, so only send headers on direct call
      if (attempt.useHeaders && hdrs) opts.headers = hdrs;
      const res = await fetch(attempt.url, opts);
      if (!res.ok) continue;
      const json = await res.json();
      const parsed = prov.parse(json);
      if (parsed) return { ok: true, ...parsed };
    } catch (e) {
      continue; // try next proxy
    }
  }
  return { ok: false, error: "CORS blocked — ทุก proxy ล้มเหลว ลองเปลี่ยน provider หรือใช้ AI Sync แทน" };
}

// Stock presets with latest known prices (March 2026)
const STOCK_PRESETS = [
  { sym: "SCB", name: "SCB X", price: 136, div: 11.28 },
  { sym: "KBANK", name: "กสิกรไทย", price: 189, div: 10.5 },
  { sym: "KTB", name: "กรุงไทย", price: 28.5, div: 2.24 },
  { sym: "BBL", name: "กรุงเทพ", price: 157, div: 9.0 },
  { sym: "TISCO", name: "ทิสโก้", price: 111, div: 8.5 },
  { sym: "PTT", name: "ปตท.", price: 30, div: 1.8 },
  { sym: "CPALL", name: "ซีพี ออลล์", price: 52, div: 1.2 },
];

const DEFAULTS = {
  name: "Suphakin", age: 30, retireAge: 55, endAge: 80,
  grossSalary: 65000, sideIncomeMonthly: 6833,
  pvdRate: 4, pvdEmployerRate: 4, socialSec: 875,
  insuranceYear: 30000,
  cashSavings: 200000, rmfBalance: 21956, pvdBalance: 36400, ssfBalance: 0, scbShares: 0,
  rmfPerMonth: 3000, ssfPerMonth: 2000, scbSharesPerMonth: 60, generalSavePerMonth: 5000,
  salaryGrowth: 5, sideIncomeGrowth: 3, inflation: 3,
  investReturnWork: 7, investReturnRetire: 4,
  scbPriceGrowth: 5, scbDivGrowth: 3,
  retireSpendMonth: 50000,
  eReceipt: 8306, travelDeduct: 308, donation: 0,
  goalHouse: 3500000, goalHouseYear: 35, goalHouseDown: 20, goalCar: 800000, goalCarYear: 37, goalCarDown: 100,
  // Market data API config (user fills in ⚙ ตั้งค่า)
  apiProvider: "itick", // key into API_PROVIDERS — iTick recommended for SET
  apiKey: "",                 // user's API key — NEVER hardcode
  apiCustomUrl: "",           // only for "custom" provider
  lastPriceUpdate: "",        // ISO date of last fetch
  updateLog: [],
};

function thaiTax(net) {
  const B = [[150000,0],[300000,.05],[500000,.1],[750000,.15],[1000000,.2],[2000000,.25],[5000000,.3],[Infinity,.35]];
  let tax = 0, prev = 0, details = [];
  for (const [l, r] of B) {
    const t = Math.max(0, Math.min(net, l) - prev);
    details.push({ range: `${fmt(prev)}-${l===Infinity?'∞':fmt(l)}`, rate: r, taxable: t, tax: t * r });
    tax += t * r; prev = l; if (net <= l) break;
  }
  return { tax: Math.max(0, tax), details };
}

function calcTax(p) {
  const sal = p.grossSalary * 12, side = p.sideIncomeMonthly * 12, gross = sal + side;
  const pvdE = p.grossSalary * (p.pvdRate / 100) * 12;
  const comb = Math.min(pvdE + p.rmfPerMonth * 12 + p.ssfPerMonth * 12, 500000);
  const ded = Math.min(sal * .5, 100000) + side * .6 + 60000 + comb + Math.min(p.insuranceYear, 100000) + p.socialSec * 12 + p.eReceipt + p.travelDeduct + p.donation;
  const net = Math.max(0, gross - ded);
  const { tax, details } = thaiTax(net);
  return { gross, ded, net, tax, details, eff: gross > 0 ? tax / gross * 100 : 0, comb };
}

function getSS(y) { return y <= 3 ? 875 : y <= 6 ? 1000 : 1150; }

function simulate(p) {
  const WY = p.retireAge - p.age, RY = p.endAge - p.retireAge;
  const rW = p.investReturnWork / 100, rR = p.investReturnRetire / 100;
  const sG = p.salaryGrowth / 100, sdG = p.sideIncomeGrowth / 100, inf = p.inflation / 100;
  const spG = p.scbPriceGrowth / 100, sdvG = p.scbDivGrowth / 100;
  let pvd = p.pvdBalance, rmf = p.rmfBalance, ssf = p.ssfBalance, gen = p.cashSavings, scb = p.scbShares;
  let sal = p.grossSalary, side = p.sideIncomeMonthly, retMo = p.retireSpendMonth;
  const rows = [];
  for (let y = 1; y <= WY; y++) {
    if (y > 1) { sal *= 1 + sG; side *= 1 + sdG; }
    const pvdE = sal * (p.pvdRate / 100) * 12, pvdEr = sal * (p.pvdEmployerRate / 100) * 12;
    pvd = pvd * (1 + rW) + pvdE + pvdEr;
    rmf = rmf * (1 + rW) + p.rmfPerMonth * 12;
    ssf = ssf * (1 + rW) + p.ssfPerMonth * 12;
    const pr = SCB_P * Math.pow(1 + spG, y), dv = SCB_D * Math.pow(1 + sdvG, y);
    scb += p.scbSharesPerMonth * 12;
    const div = scb * dv; scb += Math.floor(div / pr);
    gen = gen * (1 + rW) + p.generalSavePerMonth * 12;
    const scbV = scb * pr, tot = pvd + rmf + ssf + gen + scbV;
    const annSal = sal * 12, annSide = side * 12, ssc = getSS(y) * 12;
    const pvdDed = sal * (p.pvdRate / 100) * 12;
    const combDed = Math.min(pvdDed + p.rmfPerMonth * 12 + p.ssfPerMonth * 12, 500000);
    const allDed = Math.min(annSal * .5, 100000) + annSide * .6 + 60000 + combDed + Math.min(p.insuranceYear, 100000) + ssc + p.eReceipt + p.travelDeduct;
    const { tax } = thaiTax(Math.max(0, annSal + annSide - allDed));
    const netInc = annSal - pvdE - ssc - tax;
    const scbCost = p.scbSharesPerMonth * 12 * pr;
    const commit = p.rmfPerMonth * 12 + p.ssfPerMonth * 12 + scbCost + p.generalSavePerMonth * 12 + p.insuranceYear;
    const freeMo = Math.round((netInc + annSide - commit) / 12);
    rows.push({ y, age: p.age + y, ph: "W", sal: Math.round(sal), side: Math.round(side), pvd: Math.round(pvd), rmf: Math.round(rmf), ssf: Math.round(ssf), gen: Math.round(gen), scb: Math.floor(scb), scbV: Math.round(scbV), div: Math.round(div), tot: Math.round(tot), tax: Math.round(tax), freeMo });
  }
  for (let y = 1; y <= RY; y++) {
    retMo *= 1 + inf;
    const need = retMo * 12;
    pvd *= 1 + rR; rmf *= 1 + rR; ssf *= 1 + rR; gen *= 1 + rR;
    const pr = SCB_P * Math.pow(1 + spG, WY + y), dv = SCB_D * Math.pow(1 + sdvG, WY + y);
    const div = scb * dv;
    let left = Math.max(0, need - div);
    const w = (pool) => { const t = Math.min(pool, left); left -= t; return pool - t; };
    gen = w(gen); ssf = w(ssf); rmf = w(rmf); pvd = w(pvd);
    if (left > 0) { const s = Math.min(scb, Math.ceil(left / pr)); scb -= s; }
    const tot = Math.max(0, pvd + rmf + ssf + gen + scb * pr);
    rows.push({ y: WY + y, age: p.retireAge + y, ph: "R", sal: 0, side: 0, pvd: Math.round(pvd), rmf: Math.round(rmf), ssf: Math.round(ssf), gen: Math.round(gen), scb: Math.floor(scb), scbV: Math.round(scb * pr), div: Math.round(div), tot: Math.round(tot), tax: 0, freeMo: 0, retMo: Math.round(retMo), need: Math.round(need) });
  }
  return rows;
}

function fmt(n) { return Math.round(n).toLocaleString("th-TH"); }
function fmtM(n) { return Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + "M" : fmt(n); }

function In({ label, value, onChange, step = 1, suffix }) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setDraft(String(value)); }, [value, focused]);
  const commit = () => {
    const n = parseFloat(draft);
    if (!isNaN(n) && n !== value) onChange(n);
    else setDraft(String(value));
  };
  return (
    <label style={{ display: "block", marginBottom: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "var(--mt)", marginBottom: 2 }}>
        <span>{label}</span>{suffix && <span style={{ fontSize: 9, color: "var(--dm)" }}>{suffix}</span>}
      </div>
      <input type="text" inputMode="decimal"
        value={focused ? draft : String(value)}
        onChange={e => setDraft(e.target.value)}
        onFocus={() => { setFocused(true); setDraft(String(value)); }}
        onBlur={() => { setFocused(false); commit(); }}
        onKeyDown={e => { if (e.key === "Enter") e.target.blur(); }}
        style={{ width: "100%", padding: "5px 8px", borderRadius: 7, border: focused ? "1px solid var(--acc)" : "1px solid var(--brd)", background: "var(--inp)", color: "var(--tx)", fontSize: 12, fontWeight: 600, outline: "none", boxSizing: "border-box", transition: "border-color .15s" }} />
    </label>
  );
}

function Row({ l, v, c, bold, line, indent }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, lineHeight: 2.1, fontWeight: bold ? 700 : 400, paddingLeft: indent ? 12 : 0, borderTop: line ? "1px solid var(--brd)" : "none", paddingTop: line ? 5 : 0, marginTop: line ? 3 : 0 }}>
      <span style={{ color: "var(--mt)" }}>{l}</span>
      <span style={{ color: c || "var(--tx)" }}>{typeof v === "number" ? `฿${fmt(Math.abs(v))}` : v}</span>
    </div>
  );
}

export default function App() {
  const [p, _setP] = useState(DEFAULTS);
  const [tab, setTab] = useState("dash");
  const [loaded, setLoaded] = useState(false);
  const [impTxt, setImpTxt] = useState("");
  const [logTxt, setLogTxt] = useState("");
  const [fetchStatus, setFetchStatus] = useState({}); // { symbol: "loading"|"done"|"error: msg" }
  const timer = useRef(null);

  // Fetch all stock prices from configured API
  const fetchAllPrices = useCallback(async () => {
    const prov = API_PROVIDERS[p.apiProvider];
    if (!prov) { alert("เลือก API Provider ก่อน"); return; }
    if (prov.keyRequired && !p.apiKey) {
      alert(`${prov.label} ต้องใช้ ${prov.keyLabel || "API Key"}\n\nสมัครฟรีที่: ${prov.signup || prov.docs}`);
      return;
    }
    const symbols = ["SCB"]; // extensible: add more symbols here
    const newStatus = {};
    for (const sym of symbols) newStatus[sym] = "loading";
    setFetchStatus({ ...newStatus });

    for (const sym of symbols) {
      const result = await fetchStockPrice(sym, p.apiProvider, p.apiKey, p.apiCustomUrl);
      if (result.ok && result.price) {
        _setP(prev => {
          const next = { ...prev, lastPriceUpdate: new Date().toISOString().slice(0, 16).replace("T", " ") };
          clearTimeout(timer.current);
          timer.current = setTimeout(async () => { try { await window.storage.set(SK, JSON.stringify(next)); } catch {} }, 300);
          return next;
        });
        newStatus[sym] = `✅ ฿${result.price}${result.date ? ` (${result.date})` : ""}`;
      } else {
        newStatus[sym] = `❌ ${result.error}`;
      }
    }
    setFetchStatus({ ...newStatus });
  }, [p.apiKey, p.apiProvider, p.apiCustomUrl]);

  // ===== CLAUDE AI PRICE CHECK =====
  // Uses Anthropic API (available inside artifacts) with web_search to get real stock prices
  const [aiStatus, setAiStatus] = useState(""); // "" | "loading" | result text
  const fetchWithClaude = useCallback(async () => {
    setAiStatus("loading");
    try {
      const symbols = ["SCB"]; // extensible
      const query = `ช่วยเช็คราคาหุ้นไทย SET ตอนนี้ให้หน่อย: ${symbols.join(", ")}
ตอบเป็น JSON เท่านั้น ห้ามมี markdown หรือ backtick ห้ามมีคำอธิบาย
format: [{"symbol":"SCB","price":123.45,"dividend":11.28,"date":"2026-03-18"}]`;

      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 500,
          tools: [{ type: "web_search_20250305", name: "web_search" }],
          messages: [{ role: "user", content: query }],
        }),
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        setAiStatus(`❌ API error: ${res.status} ${errText.slice(0, 100)}`);
        return;
      }

      const data = await res.json();
      // Extract text from response blocks
      const textBlocks = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("\n");

      // Try to parse JSON from Claude's response
      const jsonMatch = textBlocks.match(/\[[\s\S]*?\]/);
      if (jsonMatch) {
        try {
          const stocks = JSON.parse(jsonMatch[0]);
          const results = [];
          for (const s of stocks) {
            if (s.symbol && s.price) {
              results.push(`${s.symbol}: ฿${s.price}${s.dividend ? ` (div ฿${s.dividend})` : ""}${s.date ? ` @${s.date}` : ""}`);
            }
          }
          if (results.length > 0) {
            _setP(prev => {
              const next = { ...prev, lastPriceUpdate: "Claude AI " + new Date().toISOString().slice(0, 16).replace("T", " ") };
              clearTimeout(timer.current);
              timer.current = setTimeout(async () => { try { await window.storage.set(SK, JSON.stringify(next)); } catch {} }, 300);
              return next;
            });
            setAiStatus("✅ " + results.join(" | ") + "\n💡 อัพเดตราคาในช่อง SCB ราคา ด้านบน หรือใช้ AI Sync tab");
          } else {
            setAiStatus("⚠ Claude ตอบมาแต่ไม่พบราคา: " + textBlocks.slice(0, 150));
          }
        } catch (parseErr) {
          setAiStatus("⚠ ได้ข้อมูลแต่ parse ไม่ได้: " + textBlocks.slice(0, 200));
        }
      } else {
        setAiStatus("⚠ " + textBlocks.slice(0, 200));
      }
    } catch (e) {
      setAiStatus("❌ " + e.message);
    }
  }, []);

  const setP = useCallback((next) => {
    const val = typeof next === "function" ? next(_setP, p) : next;
    _setP(val);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => { try { await window.storage.set(SK, JSON.stringify(val)); } catch {} }, 300);
  }, [p]);

  const u = useCallback((k, v) => {
    _setP(prev => {
      const next = { ...prev, [k]: v };
      clearTimeout(timer.current);
      timer.current = setTimeout(async () => { try { await window.storage.set(SK, JSON.stringify(next)); } catch {} }, 300);
      return next;
    });
  }, []);

  useEffect(() => {
    (async () => {
      try { const r = await window.storage.get(SK); if (r?.value) _setP({ ...DEFAULTS, ...JSON.parse(r.value) }); } catch {}
      setLoaded(true);
    })();
  }, []);

  const tax = useMemo(() => calcTax(p), [p]);
  const sim = useMemo(() => simulate(p), [p]);
  const workEnd = sim.find(d => d.age === p.retireAge);
  const last = sim[sim.length - 1];
  const peak = Math.max(...sim.map(d => d.tot), 1);
  const noMoney = sim.find(d => d.ph === "R" && d.tot <= 0);

  const pvdMo = p.grossSalary * (p.pvdRate / 100);
  const scbCostMo = p.scbSharesPerMonth * SCB_P;
  const taxMo = Math.round(tax.tax / 12);
  const commitMo = p.rmfPerMonth + p.ssfPerMonth + p.generalSavePerMonth + scbCostMo + Math.round(p.insuranceYear / 12);
  const netSal = p.grossSalary - pvdMo - p.socialSec - taxMo;
  const freeMo = netSal - commitMo + p.sideIncomeMonthly;

  if (!loaded) return <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>โหลด...</div>;

  const thS = { padding: "6px 4px", textAlign: "right", color: "var(--dm)", fontSize: 9, fontWeight: 500, borderBottom: "1px solid var(--brd)", whiteSpace: "nowrap" };
  const tdS = (c) => ({ padding: "5px 4px", textAlign: "right", color: c || "var(--tx)", fontSize: 10 });
  const Card = ({ title, color, children }) => (
    <div style={{ background: "var(--card)", border: "1px solid var(--brd)", borderRadius: 14, marginBottom: 12, overflow: "hidden" }}>
      {title && <div style={{ padding: "10px 14px", fontSize: 11, fontWeight: 700, color: color || "var(--acc)", borderBottom: "1px solid var(--brd)" }}>{title}</div>}
      <div style={{ padding: "12px 14px" }}>{children}</div>
    </div>
  );

  const tabs = [{ k: "dash", l: "📊 ภาพรวม" }, { k: "month", l: "💰 รายเดือน" }, { k: "tax", l: "🧾 ภาษี" }, { k: "retire", l: "🏖 เกษียณ" }, { k: "goals", l: "🎯 เป้าหมาย" }, { k: "cfg", l: "⚙ ตั้งค่า" }, { k: "ai", l: "🤖 AI" }];

  return (
    <div style={{ "--card": "rgba(255,255,255,.025)", "--brd": "rgba(255,255,255,.06)", "--inp": "rgba(255,255,255,.05)", "--tx": "#e2e8f0", "--mt": "#94a3b8", "--dm": "#4b5563", "--acc": "#818cf8", "--grn": "#34d399", "--red": "#f87171", "--yel": "#fbbf24", "--pur": "#a78bfa", "--blu": "#60a5fa", "--org": "#fb923c", "--pnk": "#f472b6", minHeight: "100vh", background: "linear-gradient(155deg,#0b0f1a,#111827,#0f172a)", color: "var(--tx)", fontFamily: "'Segoe UI','Noto Sans Thai',system-ui,sans-serif" }}>
      {/* NAV */}
      <div style={{ background: "linear-gradient(135deg,rgba(99,102,241,.08),rgba(236,72,153,.04))", borderBottom: "1px solid var(--brd)", padding: "12px 12px 8px" }}>
        <div style={{ maxWidth: 920, margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 15, fontWeight: 800, background: "linear-gradient(135deg,#818cf8,#f472b6)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>Life Planner</h1>
              <p style={{ margin: 0, fontSize: 9, color: "var(--mt)" }}>{p.name} • {p.age}→{p.retireAge}→{p.endAge} • ฿{fmt(p.grossSalary)}+฿{fmt(p.sideIncomeMonthly)}</p>
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, color: freeMo >= 0 ? "var(--grn)" : "var(--red)" }}>฿{fmt(freeMo)}<span style={{ fontSize: 9, fontWeight: 400, color: "var(--mt)" }}>/เดือน</span></div>
          </div>
          <div style={{ display: "flex", gap: 1, marginTop: 8, overflowX: "auto" }}>
            {tabs.map(t => <button key={t.k} onClick={() => setTab(t.k)} style={{ padding: "4px 9px", borderRadius: 6, border: "none", cursor: "pointer", whiteSpace: "nowrap", background: tab === t.k ? "rgba(129,140,248,.2)" : "transparent", color: tab === t.k ? "var(--acc)" : "var(--dm)", fontSize: 10, fontWeight: tab === t.k ? 700 : 400 }}>{t.l}</button>)}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 920, margin: "0 auto", padding: "10px 10px 36px" }}>

        {tab === "dash" && (<>
          <div style={{ background: "var(--card)", border: "1px solid var(--brd)", borderRadius: 14, marginBottom: 12, display: "flex", flexWrap: "wrap" }}>
            {[{ l: "เหลือใช้/เดือน", v: `฿${fmt(freeMo)}`, c: freeMo >= 0 ? "var(--grn)" : "var(--red)", s: "หลังหักทุกอย่าง" },
              { l: "ทรัพย์สิน@55", v: `฿${fmtM(workEnd?.tot||0)}`, c: "var(--pur)" },
              { l: "เงินหมดตอน", v: noMoney ? noMoney.age+"ปี" : "ไม่หมด✓", c: noMoney?"var(--red)":"var(--grn)" },
              { l: "ภาษี/ปี", v: `฿${fmt(tax.tax)}`, c: "var(--yel)", s: `eff ${tax.eff.toFixed(1)}%` },
            ].map((m, i) => (
              <div key={i} style={{ flex: 1, minWidth: 90, textAlign: "center", padding: "8px 2px" }}>
                <div style={{ fontSize: 8, color: "var(--dm)", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 2 }}>{m.l}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: m.c, letterSpacing: "-.03em" }}>{m.v}</div>
                {m.s && <div style={{ fontSize: 8, color: "var(--mt)", marginTop: 1 }}>{m.s}</div>}
              </div>
            ))}
          </div>
          <Card title="Wealth Timeline">
            <div style={{ display: "flex", alignItems: "flex-end", gap: 1, height: 120 }}>
              {sim.map(d => <div key={d.y} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ width: "100%", minWidth: 2, height: Math.max(1, d.tot / peak * 100), borderRadius: "2px 2px 0 0", background: d.tot <= 0 ? "var(--red)" : d.ph === "R" ? "var(--grn)" : "var(--acc)", opacity: .8 }} />
                {[35,40,45,50,55,60,70,80].includes(d.age) && <span style={{ fontSize: 7, color: "var(--dm)", marginTop: 1 }}>{d.age}</span>}
              </div>)}
            </div>
          </Card>
          <Card title="สรุปเดือนนี้" color="var(--grn)">
            <Row l="เงินเดือน Gross" v={p.grossSalary} bold />
            <Row l={`─ PVD ${p.pvdRate}%`} v={pvdMo} c="var(--acc)" indent />
            <Row l="─ ประกันสังคม" v={p.socialSec} indent />
            <Row l="─ ภาษี~" v={taxMo} c="var(--red)" indent />
            <Row l="= สุทธิเงินเดือน" v={netSal} bold line />
            <Row l="+ รายได้เสริม" v={p.sideIncomeMonthly} c="var(--blu)" />
            <Row l={`─ SCB ${p.scbSharesPerMonth} หุ้น`} v={scbCostMo} c="var(--grn)" indent />
            <Row l="─ RMF" v={p.rmfPerMonth} c="var(--pur)" indent />
            <Row l="─ SSF" v={p.ssfPerMonth} c="var(--pnk)" indent />
            <Row l="─ ออมทั่วไป" v={p.generalSavePerMonth} c="var(--yel)" indent />
            <Row l="─ ประกัน AIA" v={Math.round(p.insuranceYear / 12)} c="var(--org)" indent />
            <Row l="= เหลือใช้ชีวิต" v={freeMo} c={freeMo >= 0 ? "var(--grn)" : "var(--red)"} bold line />
          </Card>
        </>)}

        {tab === "month" && (<>
          <Card title="รายได้" color="var(--blu)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="เงินเดือน Gross" value={p.grossSalary} onChange={v => u("grossSalary", v)} step={1000} />
              <In label="รายได้เสริม/เดือน" value={p.sideIncomeMonthly} onChange={v => u("sideIncomeMonthly", v)} step={500} />
              <In label={`PVD% ลูกจ้าง`} value={p.pvdRate} onChange={v => u("pvdRate", v)} suffix={`฿${fmt(p.grossSalary * p.pvdRate / 100)}/เดือน`} />
              <In label="ประกันสังคม/เดือน" value={p.socialSec} onChange={v => u("socialSec", v)} />
            </div>
          </Card>

          <Card title="📈 หุ้น SCB DCA" color="var(--grn)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <In label="หุ้น/เดือน" value={p.scbSharesPerMonth} onChange={v => u("scbSharesPerMonth", v)} step={10} suffix={`=฿${fmt(p.scbSharesPerMonth * SCB_P)}/เดือน`} />
              <In label="ราคาปัจจุบัน (฿)" value={SCB_P} onChange={() => {}} suffix="แก้ใน ⚙ ตั้งค่า" />
              <In label="ถือปัจจุบัน (หุ้น)" value={p.scbShares} onChange={v => u("scbShares", v)} />
              <In label="ปันผล/หุ้น/ปี" value={SCB_D} onChange={() => {}} suffix="แก้ใน ⚙ ตั้งค่า" />
              <In label="ราคาโต%/ปี" value={p.scbPriceGrowth} onChange={v => u("scbPriceGrowth", v)} />
              <In label="ปันผลโต%/ปี" value={p.scbDivGrowth} onChange={v => u("scbDivGrowth", v)} />
            </div>
            <div style={{ fontSize: 9, color: "var(--dm)", marginTop: 4 }}>
              Yield ≈ {SCB_P > 0 ? ((SCB_D / SCB_P) * 100).toFixed(1) : 0}% • ต้นทุน/เดือน ฿{fmt(p.scbSharesPerMonth * SCB_P)} • DRIP เปิด (นำปันผลซื้อหุ้นเพิ่มอัตโนมัติ)
            </div>
          </Card>

          <Card title="🏦 RMF / SSF กองทุน" color="var(--pur)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="RMF/เดือน" value={p.rmfPerMonth} onChange={v => u("rmfPerMonth", v)} step={500} suffix={`=${fmt(p.rmfPerMonth * 12)}/ปี`} />
              <In label="SSF/เดือน" value={p.ssfPerMonth} onChange={v => u("ssfPerMonth", v)} step={500} suffix={`=${fmt(p.ssfPerMonth * 12)}/ปี`} />
              <In label="RMF สะสมปัจจุบัน" value={p.rmfBalance} onChange={v => u("rmfBalance", v)} step={1000} />
              <In label="SSF สะสมปัจจุบัน" value={p.ssfBalance} onChange={v => u("ssfBalance", v)} step={1000} />
            </div>
            <div style={{ borderTop: "1px solid var(--brd)", marginTop: 8, paddingTop: 8 }}>
              <div style={{ fontSize: 10, fontWeight: 600, color: "var(--pur)", marginBottom: 6 }}>ครบกำหนด → ย้ายกองทุน</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <In label="RMF ย้ายตอนอายุ" value={p.rmfMoveAge || 55} onChange={v => u("rmfMoveAge", v)} suffix="ปกติ 55 (ขายได้หลัง 55 + ถือ 5 ปี)" />
                <In label="ผลตอบแทนหลังย้าย%" value={p.rmfMoveReturn || 4} onChange={v => u("rmfMoveReturn", v)} step={0.5} suffix="กองทุนตราสารหนี้/ปันผลสูง" />
                <In label="SSF ย้ายตอนอายุ" value={p.ssfMoveAge || 40} onChange={v => u("ssfMoveAge", v)} suffix="ล็อค 10 ปี" />
                <In label="ผลตอบแทนหลังย้าย%" value={p.ssfMoveReturn || 4} onChange={v => u("ssfMoveReturn", v)} step={0.5} />
              </div>
              <div style={{ fontSize: 8, color: "var(--dm)", marginTop: 4, lineHeight: 1.6 }}>
                * RMF: ขายคืนได้เมื่ออายุ 55+ และถือครบ 5 ปี → หลังครบย้ายไปกองทุนมั่นคง<br/>
                * SSF: ล็อค 10 ปีนับจากวันซื้อ → หลังครบย้ายได้<br/>
                * ผลตอบแทนหลังย้ายคำนวณต่ำลงเพราะเน้นรักษาเงินต้น
              </div>
            </div>
            <div style={{ borderTop: "1px solid var(--brd)", marginTop: 8, paddingTop: 8 }}>
              <div style={{ fontSize: 10, color: "var(--mt)" }}>วงเงินลดหย่อน PVD+RMF+SSF</div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginTop: 4 }}>
                <span style={{ color: "var(--mt)" }}>ใช้ไป</span>
                <span style={{ color: "var(--pur)", fontWeight: 600 }}>฿{fmt(tax.comb)} / 500,000</span>
              </div>
              <div style={{ width: "100%", height: 5, background: "var(--brd)", borderRadius: 3, margin: "4px 0" }}>
                <div style={{ height: "100%", width: `${Math.min(100, tax.comb / 5000)}%`, background: "var(--pur)", borderRadius: 3 }} />
              </div>
              <div style={{ fontSize: 9, color: tax.comb < 500000 ? "var(--grn)" : "var(--yel)" }}>
                {tax.comb < 500000 ? `เหลืออีก ฿${fmt(500000 - tax.comb)} ลงทุนเพิ่มเพื่อลดภาษี` : "ใช้เต็มวงเงินแล้ว ✓"}
              </div>
            </div>
          </Card>

          <Card title="💰 ออมเพิ่มเติม" color="var(--yel)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="ออมทั่วไป/เดือน" value={p.generalSavePerMonth} onChange={v => u("generalSavePerMonth", v)} step={1000} />
              <In label="ประกัน AIA/ปี" value={p.insuranceYear} onChange={v => u("insuranceYear", v)} step={1000} suffix={`=${fmt(Math.round(p.insuranceYear / 12))}/เดือน`} />
            </div>
          </Card>

          <Card title="ผลลัพธ์ (Live — sync ทุกแท็บ)" color="var(--grn)">
            <Row l="เงินเดือน Gross" v={p.grossSalary} bold />
            <Row l={`─ PVD ${p.pvdRate}%`} v={pvdMo} c="var(--acc)" indent />
            <Row l="─ ประกันสังคม" v={p.socialSec} indent />
            <Row l="─ ภาษี (ประมาณ/เดือน)" v={taxMo} c="var(--red)" indent />
            <Row l="= สุทธิจากเงินเดือน" v={netSal} bold line />
            <Row l="+ รายได้เสริม" v={p.sideIncomeMonthly} c="var(--blu)" />
            <Row l="= รายรับรวม" v={netSal + p.sideIncomeMonthly} c="var(--grn)" bold line />
            <Row l={`─ SCB DCA ${p.scbSharesPerMonth} หุ้น ×฿${fmt(SCB_P)}`} v={scbCostMo} c="var(--grn)" indent />
            <Row l={`─ RMF`} v={p.rmfPerMonth} c="var(--pur)" indent />
            <Row l={`─ SSF`} v={p.ssfPerMonth} c="var(--pnk)" indent />
            <Row l="─ ออมทั่วไป" v={p.generalSavePerMonth} c="var(--yel)" indent />
            <Row l="─ ประกัน AIA" v={Math.round(p.insuranceYear / 12)} c="var(--org)" indent />
            <Row l="รวมลงทุน+ออม/เดือน" v={commitMo} line />
            <Row l="= เหลือใช้ชีวิต" v={freeMo} c={freeMo >= 0 ? "var(--grn)" : "var(--red)"} bold line />
            {freeMo < 0 && <div style={{ marginTop: 6, padding: "6px 10px", background: "rgba(248,113,113,.06)", borderRadius: 8, fontSize: 10, color: "var(--red)" }}>⚠ ติดลบ ฿{fmt(Math.abs(freeMo))}/เดือน — ลดการลงทุนหรือเพิ่มรายได้</div>}
            {freeMo >= 0 && <div style={{ marginTop: 6, padding: "6px 10px", background: "rgba(52,211,153,.06)", borderRadius: 8, fontSize: 10, color: "var(--grn)" }}>✓ เหลือใช้ชีวิต ฿{fmt(freeMo)}/เดือน ({((freeMo / p.grossSalary) * 100).toFixed(0)}% ของเงินเดือน)</div>}
            <div style={{ marginTop: 8, fontSize: 9, color: "var(--dm)", lineHeight: 1.6 }}>
              * PVD นายจ้างสมทบ ฿{fmt(Math.round(p.grossSalary * p.pvdEmployerRate / 100))}/เดือน (ได้ฟรี ไม่หักจากเงินเดือน)<br/>
              * ภาษีจริงหัก ณ ที่จ่ายจากเงินเดือนแล้ว ตัวเลขนี้ประมาณการ<br/>
              * RMF ย้ายกอง@{p.rmfMoveAge || 55} ({p.rmfMoveReturn || 4}%) • SSF ย้ายกอง@{p.ssfMoveAge || 40} ({p.ssfMoveReturn || 4}%)
            </div>
          </Card>
        </>)}

        {tab === "tax" && (<>
          <div style={{ background: "rgba(251,191,36,.04)", border: "1px solid rgba(251,191,36,.1)", borderRadius: 14, padding: 16, marginBottom: 12, textAlign: "center" }}>
            <div style={{ fontSize: 9, color: "var(--mt)" }}>ภาษี/ปี</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: "var(--yel)" }}>฿{fmt(tax.tax)}</div>
            <div style={{ fontSize: 9, color: "var(--dm)" }}>รายได้ ฿{fmt(tax.gross)} • สุทธิ ฿{fmt(tax.net)} • eff {tax.eff.toFixed(1)}%</div>
          </div>
          <Card title="ขั้นบันได" color="var(--yel)">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>{["ขั้น","อัตรา","เงินได้","ภาษี"].map(h=><th key={h} style={thS}>{h}</th>)}</tr></thead>
              <tbody>{tax.details.filter(d=>d.taxable>0).map((d,i)=>(
                <tr key={i}><td style={{...tdS("var(--mt)"),fontSize:8}}>{d.range}</td><td style={tdS(d.rate===0?"var(--grn)":"var(--yel)")}>{d.rate===0?"ยกเว้น":(d.rate*100)+"%"}</td><td style={tdS()}>฿{fmt(d.taxable)}</td><td style={{...tdS(d.tax>0?"var(--red)":"var(--dm)"),fontWeight:600}}>฿{fmt(d.tax)}</td></tr>
              ))}</tbody>
            </table>
          </Card>
          <Card title="วงเงินลดหย่อน" color="var(--pur)">
            <Row l="PVD+RMF+SSF ใช้ไป" v={`฿${fmt(tax.comb)} / 500,000`} c="var(--pur)" />
            <div style={{ width: "100%", height: 5, background: "var(--brd)", borderRadius: 3, margin: "6px 0" }}>
              <div style={{ height: "100%", width: `${Math.min(100, tax.comb / 5000)}%`, background: "var(--pur)", borderRadius: 3 }} />
            </div>
            <div style={{ fontSize: 10, color: "var(--grn)" }}>เหลือ ฿{fmt(500000 - tax.comb)} ลงทุนเพิ่มเพื่อลดภาษี</div>
          </Card>
          <Card title="ปรับค่าลดหย่อน" color="var(--org)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="E-Receipt" value={p.eReceipt} onChange={v => u("eReceipt", v)} step={100} />
              <In label="ท่องเที่ยว" value={p.travelDeduct} onChange={v => u("travelDeduct", v)} step={100} />
              <In label="บริจาค" value={p.donation} onChange={v => u("donation", v)} step={100} />
              <In label="ประกัน/ปี" value={p.insuranceYear} onChange={v => u("insuranceYear", v)} step={1000} />
            </div>
          </Card>
        </>)}

        {tab === "retire" && (<>
          {workEnd && <Card title={`ทรัพย์สินตอนเกษียณ (${p.retireAge})`} color="var(--pur)">
            {[{ l: "PVD+นายจ้าง", v: workEnd.pvd, c: "var(--acc)" }, { l: "RMF", v: workEnd.rmf, c: "var(--pur)" }, { l: "SSF", v: workEnd.ssf, c: "var(--pnk)" }, { l: `SCB ${fmt(workEnd.scb)} หุ้น`, v: workEnd.scbV, c: "var(--grn)" }, { l: "ออมทั่วไป", v: workEnd.gen, c: "var(--yel)" }].map((r, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, lineHeight: 2 }}>
                <span style={{ color: "var(--mt)" }}><span style={{ color: r.c }}>●</span> {r.l}</span>
                <span style={{ color: r.c, fontWeight: 600 }}>฿{fmtM(r.v)} <span style={{ fontSize: 8, color: "var(--dm)" }}>({((r.v / workEnd.tot) * 100).toFixed(0)}%)</span></span>
              </div>
            ))}
            <div style={{ borderTop: "1px solid var(--brd)", marginTop: 4, paddingTop: 4, display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>รวม</span><span style={{ color: "var(--pur)" }}>฿{fmtM(workEnd.tot)}</span></div>
          </Card>}

          <Card title={`ไทม์ไลน์เต็ม: อายุ ${p.age + 1} → ${p.endAge}`} color="var(--blu)">
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{["อายุ","ช่วง","เงินเดือน","ภาษี","เหลือใช้/เดือน","PVD","RMF+SSF","SCB หุ้น","ปันผล/ปี","ออมทั่วไป","ทรัพย์สินรวม"].map(h=><th key={h} style={thS}>{h}</th>)}</tr></thead>
                <tbody>
                  {sim.map(d => {
                    const show = d.age % 5 === 0 || d.age === p.age + 1 || d.age === p.retireAge || d.age === p.retireAge + 1 || d.age === p.endAge || d.tot <= 0;
                    if (!show && sim.length > 25) return null;
                    const isRetLine = d.age === p.retireAge + 1;
                    return (
                      <tr key={d.y} style={{ background: isRetLine ? "rgba(52,211,153,.06)" : d.age === p.retireAge ? "rgba(129,140,248,.06)" : d.tot <= 0 ? "rgba(248,113,113,.05)" : "transparent", borderTop: isRetLine ? "2px solid var(--grn)" : "none" }}>
                        <td style={{ ...tdS("var(--tx)"), fontWeight: 700, fontSize: 11 }}>{d.age}</td>
                        <td style={tdS(d.ph === "W" ? "var(--acc)" : "var(--grn)")}><span style={{ fontSize: 8, padding: "1px 4px", borderRadius: 3, background: d.ph === "W" ? "rgba(129,140,248,.15)" : "rgba(52,211,153,.15)" }}>{d.ph === "W" ? "ทำงาน" : "เกษียณ"}</span></td>
                        <td style={tdS("var(--mt)")}>{d.sal > 0 ? `฿${fmt(d.sal)}` : "—"}</td>
                        <td style={tdS("var(--red)")}>{d.tax > 0 ? `฿${fmt(d.tax)}` : "—"}</td>
                        <td style={tdS(d.ph === "W" ? (d.freeMo >= 0 ? "var(--grn)" : "var(--red)") : "var(--yel)")}>{d.ph === "W" ? `฿${fmt(d.freeMo)}` : `ใช้฿${fmt(d.retMo||0)}`}</td>
                        <td style={tdS("var(--acc)")}>฿{fmtM(d.pvd)}</td>
                        <td style={tdS("var(--pur)")}>฿{fmtM(d.rmf + d.ssf)}</td>
                        <td style={tdS("var(--grn)")}>{fmt(d.scb)}</td>
                        <td style={tdS("var(--yel)")}>฿{fmt(d.div)}</td>
                        <td style={tdS("var(--org)")}>฿{fmtM(d.gen)}</td>
                        <td style={{ ...tdS(d.tot > 0 ? "var(--tx)" : "var(--red)"), fontWeight: 800, fontSize: 11 }}>฿{fmtM(d.tot)}</td>
                      </tr>
                    );
                  }).filter(Boolean)}
                </tbody>
              </table>
            </div>
          </Card>

          <div style={{ background: noMoney ? "rgba(248,113,113,.04)" : "rgba(52,211,153,.04)", border: `1px solid ${noMoney ? "rgba(248,113,113,.12)" : "rgba(52,211,153,.12)"}`, borderRadius: 14, padding: 14, textAlign: "center", marginBottom: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: noMoney ? "var(--red)" : "var(--grn)" }}>{noMoney ? `⚠ เงินหมดตอนอายุ ${noMoney.age}` : `✓ เงินพอถึง ${p.endAge} เหลือ ฿${fmtM(last?.tot||0)}`}</div>
          </div>

          <Card title="ปรับเป้าเกษียณ" color="var(--yel)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <In label="เกษียณอายุ" value={p.retireAge} onChange={v => u("retireAge", v)} />
              <In label="อายุยืน" value={p.endAge} onChange={v => u("endAge", v)} />
              <In label="ใช้/เดือน" value={p.retireSpendMonth} onChange={v => u("retireSpendMonth", v)} step={5000} />
            </div>
          </Card>
        </>)}

        {tab === "goals" && <Card title="เป้าหมาย" color="var(--pnk)">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 10 }}>
            <In label="บ้าน (฿)" value={p.goalHouse} onChange={v => u("goalHouse", v)} step={100000} />
            <In label="ซื้อตอนอายุ" value={p.goalHouseYear} onChange={v => u("goalHouseYear", v)} />
            <In label="ดาวน์ (%)" value={p.goalHouseDown != null ? p.goalHouseDown : 20} onChange={v => u("goalHouseDown", v)} suffix="% ของราคาบ้าน" />
            <In label="รถ (฿)" value={p.goalCar} onChange={v => u("goalCar", v)} step={100000} />
            <In label="ซื้อตอนอายุ" value={p.goalCarYear} onChange={v => u("goalCarYear", v)} />
            <In label="จ่าย (%)" value={p.goalCarDown != null ? p.goalCarDown : 100} onChange={v => u("goalCarDown", v)} suffix="% เงินสด/ดาวน์" />
          </div>
          {(() => {
            const hDownPct = p.goalHouseDown != null ? p.goalHouseDown : 20;
            const cDownPct = p.goalCarDown != null ? p.goalCarDown : 100;
            const hDown = hDownPct / 100;
            const cDown = cDownPct / 100;
            const yH = Math.max(1, p.goalHouseYear - p.age);
            const dH = p.goalHouse * hDown;
            const mH = Math.round(dH / (yH * 12));
            const yC = Math.max(1, p.goalCarYear - p.age);
            const dC = p.goalCar * cDown;
            const mC = Math.round(dC / (yC * 12));
            return (<>
              <div style={{ padding: "8px 10px", background: "rgba(244,114,182,.04)", borderRadius: 8, marginBottom: 6, fontSize: 11, color: "var(--tx)" }}>
                🏠 บ้าน ฿{fmtM(p.goalHouse)} ดาวน์ {hDownPct}% = <b style={{ color: "var(--pnk)" }}>฿{fmt(dH)}</b> → ออม <b style={{ color: "var(--pnk)" }}>฿{fmt(mH)}/เดือน</b> × {yH} ปี
                {hDown < 1 && <div style={{ fontSize: 9, color: "var(--dm)", marginTop: 2 }}>ผ่อนอีก ฿{fmtM(p.goalHouse - dH)} (ยังไม่รวมดอกเบี้ยสินเชื่อ)</div>}
              </div>
              <div style={{ padding: "8px 10px", background: "rgba(96,165,250,.04)", borderRadius: 8, fontSize: 11, color: "var(--tx)" }}>
                🚗 รถ ฿{fmtM(p.goalCar)} จ่าย {cDownPct}% = <b style={{ color: "var(--blu)" }}>฿{fmt(dC)}</b> → ออม <b style={{ color: "var(--blu)" }}>฿{fmt(mC)}/เดือน</b> × {yC} ปี
                {cDown < 1 && <div style={{ fontSize: 9, color: "var(--dm)", marginTop: 2 }}>ผ่อนอีก ฿{fmtM(p.goalCar - dC)} (ยังไม่รวมดอกเบี้ยไฟแนนซ์)</div>}
              </div>
            </>);
          })()}
        </Card>}

        {tab === "cfg" && (<>
          <Card title="ส่วนตัว" color="var(--acc)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <In label="อายุ" value={p.age} onChange={v => u("age", v)} />
              <In label="เกษียณ" value={p.retireAge} onChange={v => u("retireAge", v)} />
              <In label="อายุยืน" value={p.endAge} onChange={v => u("endAge", v)} />
            </div>
          </Card>
          <Card title="รายได้ & หัก" color="var(--grn)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="เงินเดือน" value={p.grossSalary} onChange={v => u("grossSalary", v)} step={1000} />
              <In label="เสริม/เดือน" value={p.sideIncomeMonthly} onChange={v => u("sideIncomeMonthly", v)} step={500} />
              <In label="PVD% ลูกจ้าง" value={p.pvdRate} onChange={v => u("pvdRate", v)} />
              <In label="PVD% นายจ้าง" value={p.pvdEmployerRate} onChange={v => u("pvdEmployerRate", v)} />
              <In label="ปกส./เดือน" value={p.socialSec} onChange={v => u("socialSec", v)} />
              <In label="ประกัน/ปี" value={p.insuranceYear} onChange={v => u("insuranceYear", v)} step={1000} />
            </div>
          </Card>
          <Card title="เงินเก็บปัจจุบัน" color="var(--yel)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="เงินสด" value={p.cashSavings} onChange={v => u("cashSavings", v)} step={10000} />
              <In label="RMF" value={p.rmfBalance} onChange={v => u("rmfBalance", v)} step={1000} />
              <In label="PVD" value={p.pvdBalance} onChange={v => u("pvdBalance", v)} step={1000} />
              <In label="SSF" value={p.ssfBalance} onChange={v => u("ssfBalance", v)} step={1000} />
              <In label="SCB หุ้น" value={p.scbShares} onChange={v => u("scbShares", v)} />
            </div>
          </Card>
          <Card title="สมมติฐาน (%)" color="var(--pur)">
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <In label="เงินเดือนโต%" value={p.salaryGrowth} onChange={v => u("salaryGrowth", v)} />
              <In label="เสริมโต%" value={p.sideIncomeGrowth} onChange={v => u("sideIncomeGrowth", v)} />
              <In label="เงินเฟ้อ%" value={p.inflation} onChange={v => u("inflation", v)} step={0.5} />
              <In label="ผลตอบแทนทำงาน%" value={p.investReturnWork} onChange={v => u("investReturnWork", v)} />
              <In label="ผลตอบแทนเกษียณ%" value={p.investReturnRetire} onChange={v => u("investReturnRetire", v)} step={0.5} />
              <In label="SCB ราคาโต%" value={p.scbPriceGrowth} onChange={v => u("scbPriceGrowth", v)} />
              <In label="SCB ปันผลโต%" value={p.scbDivGrowth} onChange={v => u("scbDivGrowth", v)} />
            </div>
          </Card>

          {/* ===== MARKET DATA API CONFIG ===== */}
          <Card title="📡 Market Data API" color="var(--blu)">
            <div style={{ fontSize: 10, color: "var(--mt)", lineHeight: 1.6, marginBottom: 10 }}>
              เชื่อมต่อ API เพื่อดึงราคาหุ้นจริงจากตลาด SET<br/>
              เลือก Provider → ใส่ API Key → กดดึงราคา
            </div>

            {/* Provider selector */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 10, color: "var(--mt)", marginBottom: 4 }}>API Provider</div>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {Object.entries(API_PROVIDERS).map(([key, prov]) => (
                  <button key={key} onClick={() => u("apiProvider", key)} style={{
                    padding: "5px 10px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 10,
                    background: p.apiProvider === key ? "rgba(96,165,250,.2)" : "var(--inp)",
                    color: p.apiProvider === key ? "var(--blu)" : "var(--dm)",
                    fontWeight: p.apiProvider === key ? 700 : 400,
                  }}>{prov.label}</button>
                ))}
              </div>
              {(() => {
                const prov = API_PROVIDERS[p.apiProvider];
                if (!prov) return null;
                return (
                  <div style={{ fontSize: 9, color: "var(--dm)", marginTop: 4, lineHeight: 1.6 }}>
                    {prov.hint}
                    {prov.docs && <> · <a href={prov.docs} target="_blank" rel="noopener" style={{ color: "var(--blu)" }}>Docs</a></>}
                    {prov.signup && <> · <a href={prov.signup} target="_blank" rel="noopener" style={{ color: "var(--grn)", fontWeight: 600 }}>สมัครฟรี →</a></>}
                  </div>
                );
              })()}
            </div>

            {/* API Key input — only show if provider requires it */}
            {(() => {
              const prov = API_PROVIDERS[p.apiProvider];
              if (!prov) return null;
              return prov.keyRequired !== false ? (
                <div style={{ marginBottom: 8 }}>
                  <div style={{ fontSize: 10, color: "var(--mt)", marginBottom: 2 }}>
                    {prov.keyLabel || "API Key"}
                    {!p.apiKey && prov.signup && (
                      <span style={{ marginLeft: 6 }}>
                        <a href={prov.signup} target="_blank" rel="noopener" style={{ fontSize: 9, color: "var(--grn)" }}>ยังไม่มี? สมัครฟรี →</a>
                      </span>
                    )}
                  </div>
                  <input
                    type="password"
                    value={p.apiKey || ""}
                    onChange={e => u("apiKey", e.target.value)}
                    placeholder={`ใส่ ${prov.keyLabel || "API Key"}...`}
                    style={{ width: "100%", padding: "6px 10px", borderRadius: 7, border: "1px solid var(--brd)", background: "var(--inp)", color: "var(--tx)", fontSize: 11, outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
                  />
                  <div style={{ fontSize: 8, color: "var(--dm)", marginTop: 2 }}>
                    🔒 เก็บใน browser ของคุณเท่านั้น ส่งไปแค่ {prov.label}
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: 8, padding: "6px 10px", background: "rgba(52,211,153,.06)", borderRadius: 8, fontSize: 10, color: "var(--grn)" }}>
                  ✅ Provider นี้ไม่ต้องใช้ API Key — กดดึงราคาได้เลย
                </div>
              );
            })()}

            {/* Custom URL for custom provider */}
            {p.apiProvider === "custom" && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 10, color: "var(--mt)", marginBottom: 2 }}>Custom API URL Template</div>
                <input
                  type="text"
                  value={p.apiCustomUrl || ""}
                  onChange={e => u("apiCustomUrl", e.target.value)}
                  placeholder="https://api.example.com/quote/{symbol}?key={key}"
                  style={{ width: "100%", padding: "6px 10px", borderRadius: 7, border: "1px solid var(--brd)", background: "var(--inp)", color: "var(--tx)", fontSize: 10, outline: "none", boxSizing: "border-box", fontFamily: "monospace" }}
                />
                <div style={{ fontSize: 8, color: "var(--dm)", marginTop: 2 }}>
                  ใช้ {"{symbol}"} แทนชื่อหุ้น, {"{key}"} แทน API key. Response ต้องมี field "price" หรือ "data[0].close"
                </div>
              </div>
            )}

            {/* Fetch button */}
            {(() => {
              const prov = API_PROVIDERS[p.apiProvider];
              const needsKey = prov?.keyRequired !== false;
              const canFetch = !needsKey || !!p.apiKey;
              return (
                <button onClick={fetchAllPrices} disabled={!canFetch} style={{
                  padding: "7px 16px", borderRadius: 8, border: "none",
                  cursor: canFetch ? "pointer" : "not-allowed",
                  background: canFetch ? "rgba(96,165,250,.2)" : "var(--inp)",
                  color: canFetch ? "var(--blu)" : "var(--dm)",
                  fontSize: 11, fontWeight: 600, opacity: canFetch ? 1 : 0.5,
                }}>
                  📡 ดึงราคาหุ้นจาก {prov?.label || "API"}
                </button>
              );
            })()}

            {/* Fetch results */}
            {Object.keys(fetchStatus).length > 0 && (
              <div style={{ marginTop: 8, padding: "8px 10px", background: "var(--inp)", borderRadius: 8, fontSize: 10 }}>
                {Object.entries(fetchStatus).map(([sym, status]) => (
                  <div key={sym} style={{ display: "flex", justifyContent: "space-between", lineHeight: 2 }}>
                    <span style={{ color: "var(--tx)", fontWeight: 600 }}>{sym}</span>
                    <span style={{
                      color: status === "loading" ? "var(--yel)" : status.startsWith("❌") ? "var(--red)" : "var(--grn)",
                    }}>
                      {status === "loading" ? "⏳ กำลังดึง..." : status}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Last update */}
            {p.lastPriceUpdate && (
              <div style={{ fontSize: 9, color: "var(--dm)", marginTop: 6 }}>
                อัพเดตราคาล่าสุด: {p.lastPriceUpdate}
              </div>
            )}

            {/* ===== CLAUDE AI PRICE CHECK ===== */}
            <div style={{ marginTop: 12, borderTop: "1px solid var(--brd)", paddingTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "var(--pur)", marginBottom: 6 }}>🤖 ให้ Claude เช็คราคาหุ้น (ไม่ต้อง API Key)</div>
              <div style={{ fontSize: 9, color: "var(--dm)", marginBottom: 8, lineHeight: 1.6 }}>
                ใช้ Claude AI + Web Search ดึงราคาหุ้น SET จริงๆ ได้เลย<br/>
                ไม่ต้องสมัครอะไร ไม่ต้องใส่ key — Claude search ให้ทุกอย่าง
              </div>
              <button onClick={fetchWithClaude} disabled={aiStatus === "loading"} style={{
                padding: "8px 18px", borderRadius: 8, border: "none", cursor: aiStatus === "loading" ? "wait" : "pointer",
                background: "linear-gradient(135deg, rgba(129,140,248,.2), rgba(244,114,182,.15))",
                color: "var(--pur)", fontSize: 11, fontWeight: 700,
              }}>
                {aiStatus === "loading" ? "⏳ Claude กำลัง search..." : "🤖 Claude เช็คราคาหุ้น"}
              </button>
              {aiStatus && aiStatus !== "loading" && (
                <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: 8, fontSize: 10, lineHeight: 1.8, whiteSpace: "pre-wrap",
                  background: aiStatus.startsWith("✅") ? "rgba(52,211,153,.06)" : aiStatus.startsWith("❌") ? "rgba(248,113,113,.06)" : "rgba(251,191,36,.06)",
                  color: aiStatus.startsWith("✅") ? "var(--grn)" : aiStatus.startsWith("❌") ? "var(--red)" : "var(--yel)",
                  border: `1px solid ${aiStatus.startsWith("✅") ? "rgba(52,211,153,.12)" : aiStatus.startsWith("❌") ? "rgba(248,113,113,.12)" : "rgba(251,191,36,.12)"}`,
                }}>
                  {aiStatus}
                </div>
              )}
            </div>

            {/* Quick stock reference */}
            <div style={{ marginTop: 10, borderTop: "1px solid var(--brd)", paddingTop: 8 }}>
              <div style={{ fontSize: 10, color: "var(--mt)", marginBottom: 6 }}>ราคาอ้างอิง (มี.ค. 2026)</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 4 }}>
                {STOCK_PRESETS.map(s => (
                  <div key={s.sym} style={{ padding: "4px 8px", background: "var(--inp)", borderRadius: 6, fontSize: 9 }}>
                    <span style={{ fontWeight: 700, color: "var(--grn)" }}>{s.sym}</span>
                    <span style={{ color: "var(--mt)", marginLeft: 4 }}>฿{s.price}</span>
                    <span style={{ color: "var(--dm)", marginLeft: 4 }}>div ฿{s.div}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </>)}

        {tab === "ai" && (<>
          <Card title="📤 Export" color="var(--acc)">
            <p style={{ fontSize: 10, color: "var(--mt)", marginBottom: 6 }}>Copy ส่ง Claude → บอกว่าเปลี่ยนอะไร → Claude ส่ง JSON กลับ</p>
            <textarea readOnly value={JSON.stringify(p, null, 2)} onClick={e => e.target.select()} style={{ width: "100%", height: 160, padding: 8, borderRadius: 8, border: "1px solid var(--brd)", background: "var(--inp)", color: "var(--acc)", fontSize: 9, fontFamily: "monospace", resize: "vertical", boxSizing: "border-box" }} />
            <button onClick={() => navigator.clipboard?.writeText(JSON.stringify(p, null, 2))} style={{ marginTop: 4, padding: "5px 12px", borderRadius: 6, border: "none", cursor: "pointer", background: "rgba(129,140,248,.2)", color: "var(--acc)", fontSize: 10, fontWeight: 600 }}>📋 Copy</button>
          </Card>
          <Card title="📥 Import" color="var(--grn)">
            <textarea value={impTxt} onChange={e => setImpTxt(e.target.value)} placeholder="วาง JSON จาก Claude..." style={{ width: "100%", height: 100, padding: 8, borderRadius: 8, border: "1px solid var(--brd)", background: "var(--inp)", color: "var(--tx)", fontSize: 9, fontFamily: "monospace", resize: "vertical", boxSizing: "border-box" }} />
            <button onClick={() => { try { const d = JSON.parse(impTxt); const next = { ...DEFAULTS, ...d }; _setP(next); window.storage.set(SK, JSON.stringify(next)); setImpTxt(""); } catch (e) { alert("JSON ผิด: " + e.message); } }} style={{ marginTop: 4, padding: "5px 12px", borderRadius: 6, border: "none", cursor: "pointer", background: "rgba(52,211,153,.2)", color: "var(--grn)", fontSize: 10, fontWeight: 600 }}>✅ Import</button>
          </Card>
          <Card title="📝 บันทึก" color="var(--yel)">
            <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <input value={logTxt} onChange={e => setLogTxt(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && logTxt.trim()) { u("updateLog", [...(p.updateLog || []), { date: new Date().toISOString().slice(0, 10), text: logTxt.trim() }]); setLogTxt(""); } }} placeholder="บันทึกการเปลี่ยน..." style={{ flex: 1, padding: "5px 8px", borderRadius: 6, border: "1px solid var(--brd)", background: "var(--inp)", color: "var(--tx)", fontSize: 11, outline: "none" }} />
              <button onClick={() => { if (logTxt.trim()) { u("updateLog", [...(p.updateLog || []), { date: new Date().toISOString().slice(0, 10), text: logTxt.trim() }]); setLogTxt(""); } }} style={{ padding: "5px 10px", borderRadius: 6, border: "none", cursor: "pointer", background: "rgba(251,191,36,.2)", color: "var(--yel)", fontSize: 10 }}>+</button>
            </div>
            {(p.updateLog||[]).length > 0 && <div style={{ maxHeight: 120, overflowY: "auto" }}>{[...(p.updateLog||[])].reverse().map((l,i) => <div key={i} style={{ fontSize: 10, lineHeight: 1.8, borderBottom: "1px solid var(--brd)", display: "flex", justifyContent: "space-between" }}><span>{l.text}</span><span style={{ color: "var(--dm)", fontSize: 8 }}>{l.date}</span></div>)}</div>}
          </Card>
          <button onClick={async () => { if (confirm("รีเซ็ต?")) { try { await window.storage.delete(SK); } catch {} _setP(DEFAULTS); } }} style={{ padding: "5px 12px", borderRadius: 6, border: "1px solid rgba(248,113,113,.2)", background: "rgba(248,113,113,.05)", color: "var(--red)", fontSize: 10, cursor: "pointer" }}>🗑 Reset</button>
        </>)}
      </div>
    </div>
  );
}
