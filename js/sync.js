import { aggiungiSettimanaLocale } from './logica.js';
// Dati sul telefono (IndexedDB) + sincronizzazione con il Google Foglio (API Apps Script).
// L'interfaccia legge e scrive SOLO qui: il foglio viene aggiornato in background, con coda e retry.

export const API = 'https://script.google.com/macros/s/AKfycbyCbMcYE_rIGH1-2ZHRwzJ--cQGXLWw0cwkhWTrzES8yV6KZ_RWE-hnetg71FPTNxkAZw/exec';

// ---------- IndexedDB (un solo archivio chiave → valore) ----------
let dbp = null;
function db() {
  return dbp || (dbp = new Promise((ok, ko) => {
    const r = indexedDB.open('allenamento', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  }));
}
export async function leggi(k) {
  const d = await db();
  return new Promise((ok, ko) => {
    const r = d.transaction('kv').objectStore('kv').get(k);
    r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
  });
}
export async function scrivi(k, v) {
  const d = await db();
  return new Promise((ok, ko) => {
    const tx = d.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(v, k);
    tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error);
  });
}

// ---------- applica una modifica ai dati locali (uguale a quello che farà il server) ----------
export function applicaLocale(dati, op) {
  const sed = dati.sedute[op.s];
  if (op.t === 'entry') {
    const ex = sed && sed.esercizi[op.e];
    if (ex) Object.assign(ex.weeks[op.w], { peso: op.peso, reps: op.reps, nota: op.nota });
  } else if (op.t === 'sess' && sed) {
    const { peso, ...resto } = op.d;
    sed.sessione[op.w] = { ...(sed.sessione[op.w] || {}), ...resto };
    if (peso !== undefined) dati.sedute.forEach(s => { s.peso = [...(s.peso || [])]; s.peso[op.w] = peso; });
  } else if (op.t === 'svuota' && sed) {
    sed.esercizi.forEach(e => Object.assign(e.weeks[op.w], { peso: '', reps: '', nota: '' }));
    sed.sessione[op.w] = { sonno: '', rpe: '', durata: '' };
  } else if (op.t === 'saltata') {
    dati.stato.saltata = op.on ? { s: op.s, w: op.w } : null;
  } else if (op.t === 'chiusa') {
    const key = op.s + '-' + op.w;
    dati.stato.chiuse = dati.stato.chiuse.filter(x => x !== key);
    if (op.on) dati.stato.chiuse.push(key);
  } else if (op.t === 'fatica') {
    const f = (dati.stato.fatica || []).filter(x => x !== op.w);
    dati.stato.fatica = op.on ? [...f, op.w].sort((a, b) => a - b) : f;
  } else if (op.t === 'settimana') {
    aggiungiSettimanaLocale(dati.sedute, op.n);
  } else if (op.t === 'conclusa') {
    dati.stato.conclusa = op.on ? { w: op.w, quando: op.quando } : null;
  }
}

// ---------- stato della sincronizzazione ----------
export const S = {
  dati: null,          // { scheda, sedute, stato, letto }
  coda: [],            // modifiche non ancora sul foglio
  chiave: null,
  demo: false,
  inCorso: false,
  errore: '',          // ultimo problema (rete, chiave…)
  rifiutate: [],       // modifiche che il foglio ha rifiutato (con motivo)
  onCambio: () => {},  // l'app ridisegna
};

export async function avvia({ demo }) {
  S.demo = demo;
  S.chiave = await leggi('chiave');
  S.coda = (await leggi('coda')) || [];
  S.rifiutate = (await leggi('rifiutate')) || [];
  S.dati = await leggi(demo ? 'dati-demo' : 'dati');
  if (demo && !S.dati) {
    const r = await fetch('./demo.json');
    if (!r.ok) throw new Error('demo-assente');
    const j = await r.json();
    S.dati = { scheda: j.scheda, sedute: j.sedute, stato: j.stato, letto: j.letto };
    await scrivi('dati-demo', S.dati);
  }
  if (!demo) {
    window.addEventListener('online', () => sincronizza());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizza(); });
    setInterval(() => { if (S.coda.length) sincronizza(); }, 30000);
  }
}

export async function impostaChiave(k) { S.chiave = k; await scrivi('chiave', k); }

let idSeq = 0;
// mette una modifica in coda: le modifiche allo stesso esercizio/settimana si sovrascrivono
export async function accoda(op) {
  op.id = Date.now().toString(36) + '-' + (idSeq++);
  op.scheda = S.dati.scheda;          // il foglio la rifiuta se nel frattempo è arrivata la scheda nuova
  applicaLocale(S.dati, op);
  const stesso = o => o.scheda === op.scheda && o.t === op.t && o.s === op.s && o.w === op.w && (op.t !== 'entry' || o.e === op.e);
  if (op.t === 'sess') {
    const prec = S.coda.find(stesso);
    if (prec) op.d = { ...prec.d, ...op.d };
  }
  if (['entry', 'sess', 'saltata', 'chiusa', 'fatica'].includes(op.t)) S.coda = S.coda.filter(o => !stesso(o));
  if (op.t === 'svuota') S.coda = S.coda.filter(o => !(o.scheda === op.scheda && o.s === op.s && o.w === op.w && (o.t === 'entry' || o.t === 'sess')));
  S.coda.push(op);
  await Promise.all([scrivi('coda', S.coda), scrivi(S.demo ? 'dati-demo' : 'dati', S.dati)]);
  S.onCambio('coda');
  sincronizza();
}

function conTimeout(ms) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }

let attesa = 0, timerRetry = null;
// invia la coda (se c'è) e rilegge il foglio; senza rete riprova da sola
export async function sincronizza({ forza = false } = {}) {
  if (S.demo || !S.chiave || S.inCorso) return;
  if (!navigator.onLine) { S.errore = 'offline'; S.onCambio('stato'); return; }
  if (!forza && !S.coda.length && S.dati && Date.now() - (S.dati.letto || 0) < 60000) return;
  S.inCorso = true; S.onCambio('stato');
  try {
    let j;
    if (S.coda.length) {
      const inviate = S.coda.slice();
      const r = await fetch(API, {
        method: 'POST', redirect: 'follow', signal: conTimeout(45000),
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // niente preflight CORS
        body: JSON.stringify({ k: S.chiave, ops: inviate, rileggi: true }),
      });
      j = await r.json();
      if (!j.ok) throw new Error(j.err || 'errore del foglio');
      const esiti = new Map(j.esiti.map(e => [e.id, e]));
      inviate.filter(o => esiti.get(o.id) && !esiti.get(o.id).ok)
        .forEach(o => S.rifiutate.push({ op: o, err: esiti.get(o.id).err }));
      S.coda = S.coda.filter(o => !esiti.has(o.id));
      await Promise.all([scrivi('coda', S.coda), scrivi('rifiutate', S.rifiutate)]);
    } else {
      const r = await fetch(API + '?' + new URLSearchParams({ op: 'dati', k: S.chiave }), { signal: conTimeout(30000) });
      j = await r.json();
      if (!j.ok) throw new Error(j.err || 'errore del foglio');
    }
    // dati freschi dal foglio + le modifiche arrivate nel frattempo (ancora in coda)
    const dati = { scheda: j.scheda, sedute: j.sedute, stato: j.stato, letto: Date.now() };
    S.coda.filter(op => !op.scheda || op.scheda === dati.scheda).forEach(op => applicaLocale(dati, op));
    S.dati = dati;
    await scrivi('dati', dati);
    S.errore = ''; attesa = 0;
    S.inCorso = false;
    S.onCambio('dati');
    if (S.coda.length) sincronizza();
  } catch (e) {
    S.inCorso = false;
    const msg = String(e && e.message || e);
    S.errore = /non autorizzato/.test(msg) ? 'chiave' : (e.name === 'AbortError' || /fetch|network|load/i.test(msg)) ? 'rete' : msg;
    S.onCambio('stato');
    if (S.errore !== 'chiave') {                   // riprova: 5 s, 10 s, 20 s… fino a 2 min
      attesa = Math.min(120000, attesa ? attesa * 2 : 5000);
      clearTimeout(timerRetry);
      timerRetry = setTimeout(() => sincronizza({ forza: true }), attesa);
    }
  }
}
