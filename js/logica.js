// Logica dell'app allenamento: funzioni pure, senza pagina e senza Google.
// Portata 1:1 dalla v22 (src/Index.html); i test in test/ verificano che dia gli stessi risultati.

// ================= IMPOSTAZIONI PROGRESSIONE =================
// Scatto di peso: +1 kg sotto 10 kg, +2 kg tra 10 e 25, +2,5 kg sopra
export function incremento(kg) {
  if (kg < 10) return 1;      // manubri leggeri, alzate
  if (kg < 25) return 2;      // manubri medi
  return 2.5;                 // bilanciere, macchine, cavi
}
// drop set automatico (quando il target del PT contiene "drop"): pesi in % dell'ultima serie
export const DROP_PERC = [0.8, 0.6];      // es. 50 → 40 → 30
// =============================================================

// ---------- parsing ----------
export const toNum = s => { const n = parseFloat(String(s).replace(',', '.')); return isNaN(n) ? null : n; };
export const r05 = x => Math.round(x * 2) / 2;
export const aStep = x => { const s = incremento(x); return Math.round(x / s) * s; };  // arrotonda allo scatto reale
export const fmt = x => x == null ? '–' : String(r05(x)).replace('.', ',');
// peso scritto da te: mai arrotondato
export const fmtKg = x => x == null ? '' : String(Math.round(x * 10) / 10).replace('.', ',');

// "1*4-2*6-8" → [{n:1,min:4,max:4},{n:2,min:6,max:8}]
export function gruppi(target) {
  const re = /(\d+)\s*[*xX×]\s*(\d+)(?:\s*-\s*(\d+)(?!\s*[*xX×]))?/g;
  const g = []; let m;
  while ((m = re.exec(String(target || '')))) g.push({ n: +m[1], min: +m[2], max: +(m[3] || m[2]) });
  return g;
}
// un range per ogni serie
export function rangeSerie(target) {
  const out = [];
  gruppi(target).forEach((g, gi) => { for (let i = 0; i < g.n; i++) out.push({ ...g, gi }); });
  return out;
}

// formato app: "25/22/22", "6/7/6", drop set "50/50/50+40+30" → true
export const isClean = s => /^\d+(?:[.,]\d)?(?:[\/+]\d+(?:[.,]\d)?)*$/.test(String(s).trim());
// valore principale di ogni serie (prima del drop)
const mains = s => s.split('/').map(x => x.split('+')[0]);
// drop di ogni serie: "10/10+8+7" → [[], [8,7]]
export function leggiDrop(s, num) {
  s = String(s || '').trim();
  if (!s || !isClean(s)) return [];
  return s.split('/').map(x => x.split('+').slice(1).map(num));
}

// pesi: formato app oppure stima dal testo libero ("65,,57,5" → [65, 57.5])
export function leggiKg(s) {
  s = String(s || '').trim();
  if (!s) return { v: [], legacy: false };
  if (isClean(s)) return { v: mains(s).map(toNum), legacy: false };
  const t = s.toLowerCase().replace(/kg|abb\.?|bil|\(.*?\)/g, ' ').replace(/(\d),(\d)(?!\d)/g, '$1.$2');
  const v = (t.match(/\d+(?:\.\d)?/g) || []).map(Number).filter(x => x > 0 && x < 400);
  return { v, legacy: true };
}
// reps: formato app oppure stima ("8(2rir),10,8,,6/7?" → [8,10,8,6])
export function leggiReps(s) {
  s = String(s || '').trim();
  if (!s) return { v: [], legacy: false };
  if (isClean(s)) return { v: mains(s).map(Number), legacy: false };
  const t = s.replace(/\(.*?\)/g, ' ').replace(/(\d+)\/\d+/g, '$1');
  const v = (t.match(/\d+/g) || []).map(Number).filter(x => x > 0 && x <= 50);
  return { v, legacy: true };
}
// adatta la lista pesi al numero di serie (un solo valore = tutte uguali)
export function espandi(v, n) {
  if (!v.length) return Array(n).fill(null);
  return Array.from({ length: n }, (_, i) => v[Math.min(i, v.length - 1)]);
}

export const isEmpty = w => !w.peso && !w.reps;
export const isScaricoLabel = lab => /scarico/i.test(lab || '');

// settimane compilate prima di w, dalla più recente
export function compilate(ex, w) {
  const out = [];
  for (let i = w - 1; i >= 0; i--) if (!isEmpty(ex.weeks[i])) out.push({ i, ...ex.weeks[i] });
  return out;
}

// massimale stimato (Epley) della serie migliore
export function e1rm(kgS, repS) {
  const reps = leggiReps(repS).v, kg = espandi(leggiKg(kgS).v, reps.length);
  let best = null;
  reps.forEach((r, i) => { if (kg[i] && r) { const e = kg[i] * (1 + r / 30); if (!best || e > best) best = e; } });
  return best;
}

// ---------- motore suggerimenti ----------
// ex = esercizio ({weeks:[{target,peso,reps,nota}]}), w = indice settimana,
// settimane = nomi delle settimane della seduta ("WEEK 1", …, "Scarico")
// fatica = Set di indici di settimane segnate "di fatica" (stanco, sedute attaccate): carichi più bassi
// previsti, non fanno da base per le settimane dopo e i loro cali non contano. Senza fatica: identico alla v22.
export function suggerisci(ex, w, settimane, fatica) {
  const scar = i => isScaricoLabel(settimane[i]);
  const fat = i => !!(fatica && fatica.has(i));
  const cur = ex.weeks[w];
  const hist = compilate(ex, w);
  // base: ultima seduta NORMALE. Lo scarico non conta: dopo lo scarico si riparte dalla settimana prima dello scarico
  const norm = hist.find(h => !scar(h.i) && !fat(h.i));
  const prev = norm || hist[0];
  const target = cur.target || (prev && prev.target) || '';
  const rs = rangeSerie(target);
  const n = rs.length || 3;
  const res = { rs, n, kg: Array(n).fill(null), reps: Array(n).fill(''), cls: 'same', righe: [], nota: '', alert: '', trend: null };

  if (!prev) {
    res.righe = ['<span class="l">Prima seduta</span>: scegli un peso con cui chiudi il range lasciando 1–2 reps in riserva.'];
    rs.forEach((r, i) => res.reps[i] = r.min === r.max ? r.min : r.min + '-' + r.max);
    return res;
  }

  const pk = leggiKg(prev.peso), pr = leggiReps(prev.reps);
  const kg = espandi(pk.v, n);
  const legacy = pk.legacy || pr.legacy;

  // --- scarico: segue solo lo schema scritto dal PT, peso invariato ---
  if (scar(w)) {
    res.cls = 'deload';
    // peso di riferimento: quello del gruppo con lo stesso range nella seduta precedente
    // (es. scarico 3*8-12 dopo 1*4/3*8-12 → peso delle back-off, non del top set)
    const pg = gruppi(prev.target), pkAll = espandi(pk.v, pg.reduce((a, g) => a + g.n, 0) || pk.v.length || 1);
    const start = []; pg.reduce((a, g) => (start.push(a), a + g.n), 0);
    const righe = [];
    let idx = 0;
    gruppi(target).forEach(g => {
      let gi = pg.findIndex(x => x.min === g.min && x.max === g.max);
      if (gi < 0) gi = pg.length - 1;
      const ref = gi >= 0 ? pkAll[start[gi]] : pkAll[pkAll.length - 1];
      for (let k = 0; k < g.n; k++) { res.kg[idx] = ref ?? null; res.reps[idx] = g.min; idx++; }
      righe.push(`${g.n}×${g.min}${g.max !== g.min ? '-' + g.max : ''} a ${fmt(ref)} kg`);
    });
    res.righe = [`<span class="l">Scarico (schema PT)</span>: ${righe.join(', ')}. Stesso peso, reps al minimo, almeno 3 in riserva.`];
    return res;
  }

  // --- settimana di fatica: circa −10% dalla base, reps al minimo del range, niente progressione ---
  if (fat(w)) {
    res.cls = 'fatica';
    const meno = x => x ? aStep(x * 0.9) : x;            // corpo libero (0 kg) resta 0
    const gs = gruppi(target), righe = [];
    let idx = 0;
    if (!gs.length) for (let i = 0; i < n; i++) res.kg[i] = meno(kg[i]) ?? null;
    gs.forEach((g, gi) => {
      const k0 = kg[idx];
      for (let k = 0; k < g.n; k++, idx++) { res.kg[idx] = meno(kg[idx]) ?? null; res.reps[idx] = g.min === g.max ? g.min : g.min + '-' + g.max; }
      const nome = gs.length > 1 ? (g.n === 1 && gi === 0 ? 'Top set' : (gi === 0 ? 'Serie' : 'Back-off')) + ' ' : '';
      righe.push(k0 ? `${nome}${fmt(meno(k0))} kg (invece di ${fmt(k0)})` : `${nome}stesso carico`);
    });
    res.righe = [`<span class="l">Settimana di fatica</span>: ${righe.join(', ') || 'circa −10% dal solito'}. Reps nel range basso, 2–3 in riserva.`];
    res.nota = 'Se ti senti bene puoi usare il peso pieno. I cali di questa settimana non contano e la prossima riparte dai carichi di prima.';
    return res;
  }

  // --- doppia progressione per ogni gruppo di serie ---
  const gs = gruppi(target);
  const multi = gs.length > 1;
  let idx = 0, peggiore = 'same', migliore = null;
  gs.forEach((g, gi) => {
    const ids = Array.from({ length: g.n }, (_, k) => idx + k); idx += g.n;
    const reps = ids.map(i => pr.v[i]).filter(x => x != null);
    const k0 = kg[ids[0]];
    const nome = multi ? (g.n === 1 && gi === 0 ? 'Top set' : (gi === 0 ? 'Serie' : 'Back-off')) + ': ' : '';
    if (!reps.length) {
      ids.forEach(i => { res.kg[i] = kg[i]; res.reps[i] = g.min === g.max ? g.min : g.min + '-' + g.max; });
      res.righe.push(`${nome}stesso peso, completa tutte le serie.`);
      return;
    }
    const tutteTop = reps.length >= g.n && reps.every(r => r >= g.max);
    const primaSotto = reps[0] < g.min;
    const sotto = reps.filter(r => r < g.min).length;

    if (tutteTop) {
      // quante reps in più del massimo, in media: ogni 2 reps oltre = uno scatto in più (max 2 scatti)
      const oltre = reps.reduce((a, r) => a + (r - g.max), 0) / reps.length;
      const scatti = Math.min(2, 1 + Math.floor(oltre / 2));
      const nk = k0 != null ? k0 + incremento(k0) * scatti : null;
      ids.forEach(i => { res.kg[i] = kg[i] != null ? kg[i] + incremento(kg[i]) * scatti : null; res.reps[i] = g.min; });
      res.righe.push(nk != null
        ? `${nome}<span class="l">↑ ${fmt(k0)} → ${fmt(nk)} kg</span>${scatti > 1 ? ' (hai superato il range di molto: salto doppio)' : ''}, riparti da ${g.min} reps.`
        : `${nome}<span class="l">↑ range chiuso</span>: aggiungi zavorra o variante più dura.`);
      if (!migliore) migliore = 'up';
    } else if (primaSotto) {
      const giu = x => x == null ? null : x - incremento(x) > 0 ? x - incremento(x) : x;   // mai a zero o sotto
      const nk = giu(k0);
      ids.forEach(i => { res.kg[i] = giu(kg[i]); res.reps[i] = g.min; });
      res.righe.push(nk === k0                          // corpo libero (0 o vuoto) o già al minimo: niente da togliere
        ? `${nome}<span class="l">↓ sotto i ${g.min} già alla 1ª serie</span>: stesso carico, più recupero o una variante più facile.`
        : `${nome}<span class="l">↓ ${fmt(k0)} → ${fmt(nk)} kg</span>: sei sotto i ${g.min} già alla 1ª serie.`);
      peggiore = 'down';
    } else {
      ids.forEach((i, k) => { res.kg[i] = kg[i]; res.reps[i] = Math.min((pr.v[i] ?? g.min) + 1, g.max); });
      res.righe.push(`${nome}<span class="l">= ${fmt(k0)} kg</span>, punta a +1 rep${sotto ? ' sulle serie sotto i ' + g.min : ' per serie'} (fino a ${g.max}).`);
    }
  });
  // --- dopo lo scarico: mai sotto il peso già usato nello scarico (serie per serie, gruppi con lo stesso range) ---
  const sc = hist[0] && hist[0] !== prev && scar(hist[0].i) ? hist[0] : null;
  if (sc) {
    const sg = gruppi(sc.target), skv = leggiKg(sc.peso).v;
    const sAll = espandi(skv, sg.reduce((a, g) => a + g.n, 0) || skv.length || 1);
    const sStart = []; sg.reduce((a, g) => (sStart.push(a), a + g.n), 0);
    let ix = 0;
    gs.forEach((g, gi) => {
      const si = sg.findIndex(x => x.min === g.min && x.max === g.max);
      let alzato = false;
      for (let k = 0; k < g.n; k++, ix++) {
        const floor = si >= 0 ? sAll[Math.min(sStart[si] + k, sAll.length - 1)] : null;
        if (floor > 0 && res.kg[ix] != null && res.kg[ix] < floor) { res.kg[ix] = floor; res.reps[ix] = g.min; alzato = true; }
      }
      if (alzato) {
        const pes = [...new Set(res.kg.slice(ix - g.n, ix).map(fmt))].join('/');
        const nome = multi ? (g.n === 1 && gi === 0 ? 'Top set' : (gi === 0 ? 'Serie' : 'Back-off')) + ': ' : '';
        res.righe[gi] = `${nome}<span class="l">${pes} kg</span> come nello scarico (non si scende sotto), parti da ${g.min} reps.`;
      }
    });
    // se nessun gruppo resta in calo, il box non è più arancione
    if (!res.righe.some(r => r.includes('↓'))) peggiore = 'same';
  }
  res.cls = peggiore === 'down' ? 'down' : (migliore || 'same');

  // --- andamento e stallo (massimale stimato) ---
  // solo settimane normali salvate dall'app (i dati scritti a mano davano falsi allarmi)
  const storia = hist.filter(h => !scar(h.i) && !fat(h.i) && isClean(h.peso) && isClean(h.reps))
                     .map(h => e1rm(h.peso, h.reps)).filter(Boolean);
  if (storia.length >= 2) res.trend = (storia[0] - storia[1]) / storia[1] * 100;
  if (storia.length >= 3 && storia[0] <= storia[1] * 1.005 && storia[1] <= storia[2] * 1.005)
    res.alert = '⚠ Fermo da 3 sedute: più recupero tra le serie, controlla sonno/alimentazione o anticipa lo scarico.';
  if (legacy) res.nota = 'Stima letta da dati scritti a mano: controlla i valori.';
  return res;
}

// ---------- drop set proposti (target del PT con "drop") ----------
// base = peso dell'ultima serie → [−20%, −40%] arrotondati allo scatto
export function dropProposti(base) {
  return DROP_PERC.map(p => base ? aStep(base * p) : null);
}

// ---------- formato di salvataggio ----------
// serie = [{kg:'50', rp:'13', drop:false}, {kg:'40', rp:'8', drop:true}, …] nell'ordine delle righe
// → { peso: "50/50/50+40+30", reps: "13/10/10+8+7" } oppure { err }
export function componi(serie) {
  const sets = []; let lastKg = '';
  for (const r of serie) {
    let kg = String(r.kg || '').trim().replace(',', '.');
    const rp = String(r.rp || '').trim();
    if (!rp) continue;                                   // serie non fatta → ignorata
    if (!/^\d+$/.test(rp) || +rp > 50) return { err: `Reps non valide (${rp}). Per il drop set usa "+ drop".` };
    // un solo decimale: nel foglio "25,22" scritto a mano vuol dire due serie, 25 e 22
    if (kg && !/^\d{1,3}(\.\d)?$/.test(kg)) return { err: `Peso non valido (${r.kg}). Solo il numero, con un decimale al massimo: es. 22,5.` };
    if (r.drop) {                                        // drop: si aggancia all'ultima serie
      if (!sets.length) continue;
      if (!kg) return { err: 'Inserisci il peso del drop' };
      sets[sets.length - 1].kg.push(kg); sets[sets.length - 1].rp.push(rp);
      continue;
    }
    if (!kg) kg = lastKg;                                // kg vuoto = come la serie prima
    lastKg = kg; sets.push({ kg: [kg], rp: [rp] });
  }
  if (!sets.length) return { err: 'Inserisci almeno le reps di una serie' };
  // tutte uguali e senza drop → "25"; altrimenti "50/50/50+40+30"
  const kgS = sets.map(s => s.kg.join('+'));
  if (sets.some(s => !s.kg[0]) && kgS.some(Boolean)) return { err: 'Inserisci il peso della prima serie (0 = corpo libero)' };
  const peso = (kgS.every(v => v === kgS[0] && !v.includes('+')) ? kgS[0] : kgS.join('/')).replace(/\./g, ',');
  const reps = sets.map(s => s.rp.join('+')).join('/');
  return { peso, reps };
}

// ---------- esercizio in corso (bozza) ----------
// Finché mancano delle serie, il telefono tiene le righe come le hai lasciate (pesi pronti compresi) e
// l'esercizio non conta come fatto. Dopo 12 ore l'allenamento è finito: vale quello che è stato salvato.
export const mancanoReps = righe => righe.some(r => !String(r.rp || '').trim());
export const bozzaViva = (b, ora = Date.now()) => !!b && ora - b.t < 12 * 3600e3;

// ---------- ordine delle sedute ----------
// chiuse = Set di chiavi "s-w" segnate con "✓ Chiudi seduta qui": contano come complete
export const chiave = (s, w) => s + '-' + w;
export function completa(data, s, w, chiuse) {
  if (!data[s]) return false;
  if (chiuse && chiuse.has(chiave(s, w))) return true;
  return data[s].esercizi.every(e => !isEmpty(e.weeks[w]));
}

// rotazione: apre la seduta dopo l'ultima fatta (A→B→C→D→A della settimana dopo);
// se l'ultima è a metà riapre quella; prima di tutto la seduta "da recuperare" finché non è completa.
// → { s, w }
export function scegliSeduta(data, saltata, chiuse) {
  if (saltata && data[saltata.s] && !completa(data, saltata.s, saltata.w, chiuse)) return { s: saltata.s, w: saltata.w };
  const n = data[0].settimane.length, ns = data.length;
  let us = -1, uw = -1;                                   // ultima seduta in cui hai scritto qualcosa
  for (let w = 0; w < n; w++) for (let s = 0; s < ns; s++)
    if (data[s].esercizi.some(e => !isEmpty(e.weeks[w]))) { us = s; uw = w; }
  if (us < 0) return { s: 0, w: 0 };
  if (!completa(data, us, uw, chiuse)) return { s: us, w: uw };      // a metà → riprendi
  return { s: (us + 1) % ns, w: us + 1 >= ns ? Math.min(uw + 1, n - 1) : uw };
}

// settimana da aprire per una seduta scelta a mano: l'ultima con dati se a metà, altrimenti la successiva
export function primaSettimanaLibera(data, s, chiuse) {
  const sed = data[s], n = sed.settimane.length;
  let ultima = -1;
  for (let i = 0; i < n; i++) if (sed.esercizi.some(e => !isEmpty(e.weeks[i]))) ultima = i;
  if (ultima < 0) return 0;
  return completa(data, s, ultima, chiuse) ? Math.min(ultima + 1, n - 1) : ultima;
}

// ---------- progressi ----------
// Peso salito restando nel range: è il passo giusto della doppia progressione anche se il 1RM stimato
// scende (40×12 → 42,5×8). → kg in più sulla serie che è salita di più, oppure null.
export function pesoSalito(base, cur) {
  if (!base || ![base.peso, base.reps, cur.peso, cur.reps].every(isClean)) return null;
  const rs = rangeSerie(cur.target || base.target), forma = t => JSON.stringify(gruppi(t));
  if (!rs.length || (cur.target && base.target && forma(cur.target) !== forma(base.target))) return null;
  const reps = leggiReps(cur.reps).v, ka = espandi(leggiKg(base.peso).v, rs.length), kb = espandi(leggiKg(cur.peso).v, rs.length);
  if (!rs.every((r, i) => reps[i] >= r.min && kb[i] >= ka[i])) return null;
  const su = Math.max(...rs.map((_, i) => kb[i] - ka[i]));
  return su > 0 ? su : null;
}
// 1RM della settimana w contro la settimana normale precedente (come la v22)
export function confronta(sed, k, w, fatica) {
  const fat = i => !!(fatica && fatica.has(i));
  const scar = i => isScaricoLabel(sed.settimane[i]) || fat(i);
  const ex = sed.esercizi[k], cur = ex.weeks[w];
  if (isEmpty(cur)) return null;
  const prima = compilate(ex, w);
  const base = prima.find(h => !scar(h.i));
  const a = e1rm(cur.peso, cur.reps), b = base && e1rm(base.peso, base.reps);
  const storia = [{ i: w, ...cur }, ...prima].filter(h => !scar(h.i) && isClean(h.peso) && isClean(h.reps))
    .map(h => e1rm(h.peso, h.reps)).filter(Boolean);
  const stallo = storia.length >= 3 && storia[0] <= storia[1] * 1.005 && storia[1] <= storia[2] * 1.005;
  return { a, b, d: a && b ? (a - b) / b * 100 : null, stallo: stallo && !fat(w), fatica: fat(w), salita: scar(w) ? null : pesoSalito(base, cur), man: !(isClean(cur.peso) && isClean(cur.reps)), cur };
}
// badge: 'st' stallo · 'nuovo' · 'up' (>1%) · 'dn' (<−1%) · 'eq'
export function esito(r) {
  if (r.fatica) return 'fat';
  if (r.salita) return 'up';
  if (r.stallo) return 'st';
  if (r.d == null) return 'nuovo';
  return r.d > 1 ? 'up' : r.d < -1 ? 'dn' : 'eq';
}
// punti del grafico 1RM di un esercizio
export function serie1RM(sed, k, fatica) {
  return sed.esercizi[k].weeks.map((w, i) => {
    if (isEmpty(w)) return null;
    const e = e1rm(w.peso, w.reps), kgs = leggiKg(w.peso).v.filter(x => x != null);
    return e ? { i, v: e, lab: kgs.length ? fmt(Math.max(...kgs)) : null, sc: isScaricoLabel(sed.settimane[i]) || !!(fatica && fatica.has(i)), man: !(isClean(w.peso) && isClean(w.reps)) } : null;
  }).filter(Boolean);
}
// carico settimanale sRPE = somma di RPE × minuti delle sedute (accetta "5,5")
export function caricoSettimanale(sedute) {
  const n = sedute[0].settimane.length;
  return Array.from({ length: n }, (_, w) => sedute.reduce((a, sed) => {
    const v = (sed.sessione || [])[w] || {};
    return a + ((toNum(v.rpe) || 0) * (toNum(v.durata) || 0));
  }, 0));
}
// rapporto della settimana w con la media delle ultime 4 (w compresa, solo settimane con carico)
export function rapportoCarico(carico, w) {
  const ult = carico.slice(Math.max(0, w - 3), w + 1).filter(Boolean);
  const media = ult.length ? ult.reduce((a, b) => a + b, 0) / ult.length : 0;
  const r = media && carico[w] ? carico[w] / media : null;
  const zona = r == null ? '' : r > 1.5 ? 'rosso' : r > 1.3 ? 'arancio' : r >= 0.8 ? 'verde' : 'basso';
  return { r, zona };
}
export function sonnoMedio(sedute) {
  return sedute[0].settimane.map((_, w) => {
    const v = sedute.map(sed => toNum(((sed.sessione || [])[w] || {}).sonno)).filter(x => x > 0);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  });
}
export function pesoCorporeo(sedute) {
  return sedute[0].settimane.map((_, w) => { const v = toNum((sedute[0].peso || [])[w]); return v > 20 ? v : null; });
}

// primo esercizio non fatto (da cui ripartire aprendo una seduta)
export function primoNonFatto(data, s, w) {
  const f = data[s].esercizi.findIndex(e => isEmpty(e.weeks[w]));
  return f < 0 ? 0 : f;
}

// ---------- fine della scheda ("🏁 Termina qui e concludi") ----------
// ultima settimana in cui c'è almeno un esercizio compilato (-1 se nessuna)
export function ultimaSettimanaConDati(data) {
  let u = -1;
  data.forEach(sed => sed.esercizi.forEach(e => e.weeks.forEach((w, i) => { if (!isEmpty(w) && i > u) u = i; })));
  return u;
}
// riepilogo del blocco fino alla settimana wFine compresa:
// sedute fatte, settimane allenate, carico totale e 1RM della prima settimana normale contro l'ultima, per esercizio
export function riepilogoScheda(data, wFine, chiuse, fatica) {
  const fat = i => !!(fatica && fatica.has(i));
  const lab = data[0].settimane;
  let fatte = 0, complete = 0;
  const settimane = new Set();
  for (let w = 0; w <= wFine; w++) data.forEach((sed, s) => {
    if (!sed.esercizi.some(e => !isEmpty(e.weeks[w]))) return;
    fatte++; settimane.add(w);
    if (completa(data, s, w, chiuse)) complete++;
  });
  const carico = caricoSettimanale(data).slice(0, wFine + 1).reduce((a, b) => a + b, 0);
  const esercizi = [];
  data.forEach(sed => sed.esercizi.forEach(ex => {
    // solo dati salvati dall'app: quelli scritti a mano davano cali e salti falsi
    const pts = ex.weeks.slice(0, wFine + 1).map((w, i) => ({ i, w }))
      .filter(x => !isEmpty(x.w) && !isScaricoLabel(lab[x.i]) && !fat(x.i) && isClean(x.w.peso) && isClean(x.w.reps))
      .map(x => ({ i: x.i, v: e1rm(x.w.peso, x.w.reps) })).filter(x => x.v);
    if (pts.length < 2) return;
    const a = pts[0], b = pts[pts.length - 1];
    esercizi.push({ seduta: sed.id, nome: ex.nome, da: a.v, a: b.v, wDa: a.i, wA: b.i, d: (b.v - a.v) / a.v * 100, salita: pesoSalito(ex.weeks[a.i], ex.weeks[b.i]) });
  }));
  esercizi.sort((x, y) => y.d - x.d);
  const pc = pesoCorporeo(data).slice(0, wFine + 1).map((v, i) => ({ v, i })).filter(x => x.v != null);
  const peso = pc.length >= 2 ? { da: pc[0].v, a: pc[pc.length - 1].v, wDa: pc[0].i, wA: pc[pc.length - 1].i } : null;
  const record = [];
  data.forEach(sed => sed.esercizi.forEach(ex => {
    for (let w = 0; w <= wFine; w++) if (isRecord(ex, w, lab)) { record.push({ seduta: sed.id, nome: ex.nome, w }); }
  }));
  return {
    fatte, complete, settimane: settimane.size, carico, peso, record,
    fatica: [...(fatica || [])].filter(i => i <= wFine).sort((a, b) => a - b),
    esercizi, migliorati: esercizi.filter(x => x.d > 1 || x.salita).length, calati: esercizi.filter(x => x.d < -1 && !x.salita).length,
  };
}

// ---------- record personali ----------
// la settimana w è un record se il suo 1RM stimato (dati dell'app, no scarico) supera tutte le settimane prima
export function isRecord(ex, w, settimane, fatica) {
  const cur = ex.weeks[w];
  if (!cur || isEmpty(cur) || !isClean(cur.peso) || !isClean(cur.reps) || isScaricoLabel(settimane[w])) return false;
  const v = e1rm(cur.peso, cur.reps);
  if (!v) return false;
  const prima = compilate(ex, w).filter(h => !isScaricoLabel(settimane[h.i]) && isClean(h.peso) && isClean(h.reps)).map(h => e1rm(h.peso, h.reps)).filter(Boolean);
  return prima.length > 0 && v > Math.max(...prima) * 1.001;
}

// ---------- settimane aggiunte (uguale a quello che fa il foglio) ----------
// nuova settimana "WEEK n" con i target dell'ultima settimana normale, dati vuoti
export function aggiungiSettimanaLocale(data, fino) {
  while (data[0].settimane.length < fino) {
    const lab = data[0].settimane, n = lab.length;
    let src = n - 1; while (src > 0 && isScaricoLabel(lab[src])) src--;
    data.forEach(sed => {
      sed.settimane = [...sed.settimane, 'WEEK ' + (n + 1)];
      sed.esercizi.forEach(e => e.weeks.push({ target: e.weeks[src].target, peso: '', reps: '', nota: '' }));
      sed.sessione = [...(sed.sessione || []), { sonno: '', rpe: '', durata: '' }];
      sed.peso = [...(sed.peso || []), ''];
    });
  }
}

// ---------- testo del riepilogo da mandare al PT ----------
export function testoRiepilogo(nomeScheda, lab, wFine, r) {
  const pc = d => (d > 0 ? '+' : '') + d.toFixed(0) + '%';
  const righe = [`🏁 Blocco ${nomeScheda} concluso a ${lab[wFine]}`,
    `${r.settimane} settimane · ${r.fatte} sedute (${r.complete} complete)`];
  if (r.carico) righe.push(`Carico totale: ${Math.round(r.carico)} UA`);
  if (r.fatica && r.fatica.length) righe.push(`Settimane di fatica (feste, sedute attaccate): ${r.fatica.map(i => lab[i]).join(', ')}: non contano nei confronti`);
  if (r.peso) righe.push(`Peso corporeo: ${fmt(r.peso.da)} → ${fmt(r.peso.a)} kg`);
  righe.push(`Esercizi: ↑ ${r.migliorati} · = ${r.esercizi.length - r.migliorati - r.calati} · ↓ ${r.calati}`);
  const top = r.esercizi.filter(x => x.d > 1).slice(0, 5);
  if (top.length) { righe.push('', 'Progressi migliori (1RM stimato):'); top.forEach(x => righe.push(`• ${x.nome}: ${fmt(x.da)} → ${fmt(x.a)} kg (${pc(x.d)})`)); }
  const giu = r.esercizi.filter(x => x.d < -1 && !x.salita);
  if (giu.length) { righe.push('', 'In calo:'); giu.forEach(x => righe.push(`• ${x.nome}: ${fmt(x.da)} → ${fmt(x.a)} kg (${pc(x.d)})`)); }
  return righe.join('\n');
}
