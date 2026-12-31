import * as L from './logica.js';
import { S as SY, avvia, accoda, sincronizza, impostaChiave, leggi, scrivi } from './sync.js';

const $ = s => document.querySelector(s);
const inCima = () => { $('#app').scrollTop = 0; };       // scorre #app, non la pagina
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NOTE_RAPIDE = ['RIR 0', 'RIR 1', 'RIR 2', 'dolore', 'tecnica'];
// icone (tratto 2px, stile iOS): ic('flag'), ic('trash', 'rosso')…
const IC = {
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor"/>',
  menu: '<path d="M4.5 7h15M4.5 12h15M4.5 17h15"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  timer: '<circle cx="12" cy="13.5" r="7"/><path d="M12 10v3.5l2.5 1.5M9.5 3h5"/>',
  flag: '<path d="M5.5 21V4M5.5 4.5h11l-2.2 4 2.2 4h-11"/>',
  batt: '<rect x="3" y="7.5" width="16" height="9" rx="2.5"/><path d="M21.5 10.5v3"/><rect x="5.5" y="10" width="3.5" height="4" rx=".8" fill="currentColor" stroke="none"/>',
  trophy: '<path d="M8 4.5h8v5a4 4 0 01-8 0zM8 6.5H5a3 3 0 003 4M16 6.5h3a3 3 0 01-3 4M12 13.5v3.5M8.5 20h7M9.5 17h5"/>',
  share: '<path d="M12 3.5v11M8 7.5l4-4 4 4M5.5 12.5v6a2 2 0 002 2h9a2 2 0 002-2v-6"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 12a2 2 0 002 2h5a2 2 0 002-2l1-12M9.5 7V4.5h5V7"/>',
  skip: '<path d="M5.5 6l8 6-8 6zM17.5 6v12"/>',
  undo: '<path d="M9 14.5L4.5 10 9 5.5M4.5 10h10a5 5 0 010 10h-3"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chart: '<path d="M3.5 17.5l5-5 4 3 8-8M15.5 7.5h5v5"/>',
  paste: '<rect x="6" y="4.5" width="12" height="16" rx="2.5"/><path d="M9.5 4.5v-1h5v1M9.5 10h5M9.5 14h5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  warn: '<path d="M12 4l9 16H3zM12 10v4.5M12 17.5v.5"/>',
};
const ic = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;

// ---------- stato dell'interfaccia ----------
let S = 0, W = 0, IDX = 0, TAB = 'oggi';
let TIMER = null;              // cronometro seduta { t, s, w }
let SUG = null;                // suggerimento dell'esercizio visibile
let DIRTY = false;             // esercizio visibile modificato e non salvato
let RT = null;                 // mini cronometro di recupero
let MSG = '';                  // messaggio sotto l'esercizio
let MSGSESS = '';              // messaggio nel riquadro seduta
let MENU = false;              // menu della seduta aperto
let GRAF = new Set();          // grafici aperti in Progressi
let BOZZE = {};                // esercizi lasciati a metà: { 'scheda|s|e|w': {s,e,w,t,righe,nota} }
let SCHEDA = '';               // scheda mostrata: se cambia, gli indici S/W/IDX non valgono più
let VEDI = false;              // scheda conclusa: mostra comunque le sedute (invece del riepilogo finale)

const D = () => SY.dati;
const sed = () => D().sedute[S];
const chiuse = () => new Set(D().stato.chiuse || []);
const chiaveB = (s, e, w) => [D().scheda, s, e, w].join('|');
const bozza = (s, e, w) => { const b = BOZZE[chiaveB(s, e, w)]; return L.bozzaViva(b) ? b : null; };
// pallino giallo: solo se c'è davvero qualcosa di fatto (non se hai solo toccato i kg o cancellato le reps)
const aMeta = (s, e, w) => { const b = bozza(s, e, w); return !!b && (b.righe.some(r => r.rp) || !L.isEmpty(D().sedute[s].esercizi[e].weeks[w])); };
const salvaBozze = () => scrivi(SY.demo ? 'bozze-demo' : 'bozze', BOZZE);
// ultima bozza con almeno una serie fatta (di una seduta, o di tutte), se la seduta non è stata chiusa
const bozzaRecente = s => Object.entries(BOZZE).filter(([k, b]) => k === chiaveB(b.s, b.e, b.w) && L.bozzaViva(b) && (s == null || b.s === s) &&
  D().sedute[b.s]?.esercizi[b.e]?.weeks[b.w] && !chiuse().has(b.s + '-' + b.w) && b.righe.some(r => r.rp)).map(x => x[1]).sort((a, b) => b.t - a.t)[0];
const fatto = (s, e, w) => !L.isEmpty(D().sedute[s].esercizi[e].weeks[w]) && !bozza(s, e, w);
const primoNonFatto = (s, w) => Math.max(0, D().sedute[s].esercizi.findIndex((_, e) => !fatto(s, e, w)));
const completa = (s, w) => L.completa(D().sedute, s, w, chiuse()) && (chiuse().has(s + '-' + w) || fatti(s, w) === D().sedute[s].esercizi.length);
const conclusa = () => D().stato.conclusa || null;
const fatica = () => new Set(D().stato.fatica || []);
const fatti = (s, w) => D().sedute[s].esercizi.filter((_, e) => fatto(s, e, w)).length;

// ================= AVVIO =================
async function start() {
  window.__avviata = true;            // i file dell'app sono stati caricati: il paracadute in index.html non serve
  const demo = new URLSearchParams(location.search).has('demo');
  const m = location.hash.match(/k=([\w-]{32,})/);
  try { await avvia({ demo }); }
  catch (e) {
    if (demo) { $('#main').innerHTML = `<div class="vuoto"><b>La modalità prova funziona solo sul PC</b><br>(npm run serve). Online usa l'app normale.<div class="btns"><button class="save" data-a="senzaDemo">Apri l'app</button></div></div>`; return; }
    throw e;
  }
  if (m) { await impostaChiave(m[1]); history.replaceState(null, '', location.pathname + location.search); }
  TIMER = (await leggi('timer')) || null;
  BOZZE = Object.fromEntries(Object.entries((await leggi(demo ? 'bozze-demo' : 'bozze')) || {}).filter(([, b]) => L.bozzaViva(b)));
  let pronto = !!D();
  if (pronto) SCHEDA = D().scheda;
  // dati nuovi dal foglio: ridisegna (ma non mentre stai scrivendo in un esercizio)
  SY.onCambio = cosa => {
    if (cosa !== 'dati') return drawSync();
    if (!pronto) { pronto = true; SCHEDA = D().scheda; scegli(); return render(); }
    if (D().scheda !== SCHEDA) {                 // è arrivata la scheda nuova del PT: si riparte da lì
      SCHEDA = D().scheda; DIRTY = false; MSG = ''; MSGSESS = 'Scheda nuova: ' + esc(SCHEDA); VEDI = false; GRAF.clear(); recStop();
      if (TIMER) { TIMER = null; scrivi('timer', null); }
      scegli(); return render();
    }
    if (DIRTY || document.activeElement?.tagName === 'INPUT') return drawSync();
    render();
  };
  if (!demo && !SY.chiave) return schermataChiave();
  if (!pronto) {
    $('#main').innerHTML = '<div class="vuoto">Primo avvio: scarico la scheda dal foglio…<div id="sync"></div></div>';
    return sincronizza({ forza: true });
  }
  scegli(); render();
  recRiprendi(await leggi(chiaveRec()));
  sincronizza();
}

function scegli() {
  const r = L.scegliSeduta(D().sedute, D().stato.saltata, chiuse());
  const b = bozzaRecente();                      // esercizio lasciato a metà → si riprende da lì
  S = b ? b.s : r.s; W = b ? b.w : r.w; IDX = b ? b.e : primoNonFatto(S, W);
}

function schermataChiave() {
  $('#hdr').innerHTML = '<div class="hrow"><div class="htit"><small>Allenamento</small><b>Collega il foglio</b></div></div>';
  $('#main').innerHTML = `<div class="card"><p>Se hai appena copiato la chiave da Safari, tocca <b>Incolla chiave</b>.</p>
    <div class="btns"><button class="save" data-a="incollaChiave">${ic('paste')} Incolla chiave</button></div>
    <p class="nota2">Oppure riapri il link di configurazione, o scrivi la chiave qui:</p>
    <input id="kin" class="nota" placeholder="Chiave" autocomplete="off" autocapitalize="off" spellcheck="false">
    <div class="btns"><button class="sec" data-a="salvaChiave">Collega</button></div>
    <div class="st" id="kst"></div></div>`;
  $('#tabbar').hidden = true;
}
// aperta in Safari (non dall'icona): guida per installarla sulla schermata Home
const installata = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function guidaInstalla() {
  if (SY.demo || installata() || sessionStorage.getItem('guida-no')) return '';
  return `<div class="guida"><b>Installa l'app sul telefono</b>
    <ol><li>Tocca <b>Copia chiave</b> qui sotto</li><li>Tocca <b>Condividi</b> <span class="ico">⬆︎</span> → <b>Aggiungi alla schermata Home</b></li>
    <li>Apri l'app dall'icona: se chiede la chiave, tocca <b>Incolla chiave</b></li></ol>
    <div class="btns"><button class="save" data-a="copiaChiave">Copia chiave</button><button class="sec" data-a="noGuida">Più tardi</button></div></div>`;
}

// ================= RENDER =================
function render() {
  if (!D()) return;
  $('#tabbar').hidden = false;
  if (S >= D().sedute.length) S = 0;
  renderHeader();
  if (TAB === 'oggi') renderOggi();
  else if (TAB === 'prog') renderProg();
  else renderStor();
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.t === TAB));
  drawSync();
}

function renderHeader() {
  const sd = sed(), lab = sd.settimane;
  const fine = TAB === 'oggi' && conclusa() && !VEDI;
  const tit = fine ? 'Scheda conclusa' : TAB === 'oggi' ? `Seduta ${sd.id} · ${lab[W] || ''}` : TAB === 'prog' ? (lab[W] || '') : 'Storico';
  const sub = fine ? 'Blocco ' + D().scheda : TAB === 'oggi' ? (sd.focus || 'Allenamento') : TAB === 'prog' ? 'Progressi' : 'Blocco ' + esc(D().scheda);
  let h = `<div class="hrow"><div class="htit"><small>${esc(sub)}</small><b>${esc(tit)}</b></div>${TIMER ? '<div id="tbar"></div>' : ''}</div>`;
  if (TAB === 'oggi' && !fine) h += `<div class="row">${D().sedute.map((s, i) =>
    `<button class="chip ${i === S ? 'on' : ''}" data-a="pickS" data-i="${i}">${esc(s.id)}<small>${esc(s.focus)}</small></button>`).join('')}</div>`;
  if (TAB !== 'stor' && !fine) h += `<div class="row weeks">${lab.map((l, i) => {
    const ok = TAB === 'oggi' && completa(S, i), off = conclusa() && i > conclusa().w;
    return `<button class="chip ${i === W ? 'on' : ''} ${ok ? 'done' : ''} ${off ? 'off' : ''}" data-a="pickW" data-i="${i}">${esc(l || 'W' + (i + 1))}${fatica().has(i) ? '<i class="dotfat"></i>' : ''}</button>`;
  }).join('')}</div>`;
  h += '<div id="sync"></div>';
  $('#hdr').innerHTML = h;
  const on = document.querySelector('.weeks .on');
  if (on) try { on.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) {}
  drawTimer();
}

function drawSync() {
  const el = $('#sync'); if (!el) return;
  const n = SY.coda.length;
  let t = '', cls = '';
  if (SY.demo) t = 'Modalità prova: i dati non vanno sul foglio';
  else if (SY.errore === 'chiave') { t = 'Chiave non valida: riapri il link di configurazione'; cls = 'err'; }
  else if (n && (SY.errore === 'rete' || SY.errore === 'offline')) t = `⏳ ${n} ${n === 1 ? 'modifica' : 'modifiche'} sul telefono: le invio appena c'è rete`;
  else if (n) t = `↻ Invio ${n} ${n === 1 ? 'modifica' : 'modifiche'} al foglio…`;
  else if (SY.errore && SY.errore !== 'rete' && SY.errore !== 'offline') { t = SY.errore; cls = 'err'; }
  if (SY.rifiutate.length) {
    const r = SY.rifiutate[SY.rifiutate.length - 1];
    const o = r.op || {}, che = o.t === 'entry' ? ` (${o.nome}: ${o.peso || '–'} kg × ${o.reps})` : '';
    t = `Il foglio ha rifiutato una modifica${che}: ${r.err}`; cls = 'err';
  }
  el.className = cls; el.innerHTML = t ? (cls ? ic('warn') : '') + esc(t) + (SY.rifiutate.length ? ' <button class="x" data-a="okRif">OK</button>' : '') : '';
}

// ---------- OGGI ----------
function renderOggi() {
  if (conclusa() && !VEDI) { $('#main').innerHTML = renderConclusa(); DIRTY = false; return; }
  const sd = sed(), es = sd.esercizi;
  if (IDX >= es.length) IDX = 0;
  let h = guidaInstalla();
  const nW = sd.settimane.length;
  if (!conclusa() && W === nW - 1) h += `<div class="avviso"><div><b>${ic('cal')} Ultima settimana della scheda</b><span>Il PT è in ritardo con la scheda nuova? Aggiungi una settimana o chiudi il blocco.</span></div>
    <div class="btns"><button class="sec" data-a="piuSett">${ic('plus')} WEEK ${nW + 1}</button><button class="sec verde" data-a="concludi">${ic('flag')} Concludi</button></div></div>`;
  if (conclusa()) h += `<div class="salt fine"><span>${ic('flag')} Scheda conclusa a <b>${esc(sd.settimane[conclusa().w])}</b></span><button class="sec" data-a="vediFine">Riepilogo</button></div>`;
  const st = D().stato;
  if (st.saltata && D().sedute[st.saltata.s]) {
    const ss = D().sedute[st.saltata.s], qui = S === st.saltata.s && W === st.saltata.w;
    h += `<div class="salt"><span>${ic('undo')} Da recuperare: <b>Seduta ${esc(ss.id)} · ${esc(ss.settimane[st.saltata.w])}</b></span>
      ${qui ? '' : '<button class="sec" data-a="vaiSalt">Apri</button>'}<button class="sec ico" data-a="annullaSalt">${ic('close')}</button></div>`;
  }
  h += renderSessione();
  h += renderPager();
  h += es.length ? renderEsercizio(IDX) : '<div class="vuoto">Nessun esercizio</div>';
  $('#main').innerHTML = h;
  document.querySelectorAll('[data-f=rp]').forEach(colora);
  DIRTY = false;
}

function renderSessione() {
  const sd = sed(), v = (sd.sessione || [])[W] || {}, peso = (sd.peso || [])[W] || '';
  const n = sd.esercizi.length, f = fatti(S, W), iniziata = sd.esercizi.some(e => !L.isEmpty(e.weeks[W])), chiusa = chiuse().has(S + '-' + W);
  const inp = (id, lab, val, mode, ph) =>
    `<div><label>${lab}</label><input id="${id}" inputmode="${mode}" value="${esc(val)}" placeholder="${ph}"></div>`;
  const timerQui = TIMER && TIMER.s === S && TIMER.w === W;
  return `<div class="sess">
    <div class="sh"><div class="cnt"><b>${f}/${n}</b><span>${f === n ? 'completa' : chiusa ? 'chiusa qui' : 'esercizi'}</span></div>
      ${TIMER ? (timerQui ? `<span class="tt2" id="tt2"></span><button class="stop" data-a="stopT">${ic('stop')} Stop</button>` : '') : `<button class="start" data-a="startT">${ic('play')} Inizia</button>`}
      <button class="menu" data-a="menu" aria-label="Menu seduta">${ic(MENU ? 'close' : 'menu')}</button></div>
    <div class="prog"><i style="width:${n ? Math.round(f / n * 100) : 0}%"></i></div>
    ${iniziata && f < n && !chiusa ? `<button class="chiudi" data-a="chiudiQui">${ic('check')} Chiudi seduta qui</button>` : ''}
    ${chiusa && f < n ? `<button class="chiudi" data-a="riapri">${ic('undo')} Riapri questa seduta</button>` : ''}
    <div class="smenu" ${MENU ? '' : 'hidden'}>
      <div class="sgrid">
        ${inp('s_sonno', 'Sonno (h)', v.sonno || '', 'decimal', '7,5')}
        ${inp('s_peso', 'Peso (kg)', peso, 'decimal', '72,4')}
        ${inp('s_rpe', 'RPE (0-10)', v.rpe || '', 'decimal', '0-10')}
        ${inp('s_dur', 'Durata (min)', v.durata || '', 'numeric', '75')}
      </div>
      <div class="btns"><button class="save" data-a="saveSess">Salva dati seduta</button></div>
      <div class="lista">
        ${D().stato.saltata ? '' : voce('saltata', 'skip', 'Seduta saltata', 'La recupero dopo', 'arancio')}
        ${fatica().has(W) ? voce('fatica', 'undo', `${esc(sd.settimane[W])} non è più di fatica`, 'Torna ai suggerimenti normali', 'blu')
          : voce('fatica', 'batt', 'Settimana di fatica', `${esc(sd.settimane[W])}: carichi più bassi, i cali non contano`, 'blu')}
        ${conclusa() ? '' : voce('concludi', 'flag', 'Termina qui e concludi la scheda', 'Riepilogo del blocco, da mandare al PT', 'verde')}
        ${iniziata ? voce('svuota', 'trash', 'Svuota seduta', `Cancella i dati di ${esc(sd.id)} · ${esc(sd.settimane[W])}`, 'rosso') : ''}
      </div>
    </div>
    <div class="st">${MSGSESS}</div></div>`;
}

// riepilogo finale della scheda conclusa
function renderConclusa() {
  const c = conclusa(), sedute = D().sedute, lab = sedute[0].settimane;
  const r = L.riepilogoScheda(sedute, c.w, chiuse(), fatica());
  const pc = d => (d > 0 ? '+' : '') + d.toFixed(0) + '%';
  const riga = x => `<div class="li"><div class="n"><b>${esc(x.nome)}</b><span>Seduta ${esc(x.seduta)} · 1RM ${L.fmt(x.da)} → ${L.fmt(x.a)} kg (${esc(lab[x.wDa])} → ${esc(lab[x.wA])})</span></div>` +
    `<span class="badge ${x.d > 1 ? 'b-up' : x.d < -1 ? 'b-dn' : 'b-eq'}">${x.d > 1 ? '↑' : x.d < -1 ? '↓' : '='} ${pc(x.d)}</span></div>`;
  const top = r.esercizi.filter(x => x.d > 1).slice(0, 5), giu = r.esercizi.filter(x => x.d < -1 && !x.salita).slice(-3).reverse();
  const quando = c.quando ? new Date(c.quando).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : '';
  return `<div class="hero">
      <div class="hero-ico">${ic('flag')}</div>
      <b>Blocco ${esc(D().scheda)} concluso</b>
      <span>Terminato a <b>${esc(lab[c.w])}</b>${quando ? ' il ' + esc(quando) : ''}. In attesa della scheda nuova del PT.</span>
      <button class="save" data-a="condividi">${ic('share')} Manda il riepilogo al PT</button>
    </div>
    <div class="kpi"><div><b>${r.settimane}</b><span>settimane</span></div><div><b>${r.fatte}</b><span>sedute fatte</span></div><div><b>${r.complete}</b><span>complete</span></div></div>
    <div class="kpi"><div><b class="verde">${r.migliorati}</b><span>↑ esercizi migliorati</span></div><div><b>${r.esercizi.length - r.migliorati - r.calati}</b><span>= stabili</span></div><div><b class="rosso">${r.calati}</b><span>↓ calati</span></div></div>
    <div class="box mini2">
      ${r.carico ? `<div><span>Carico totale (sRPE)</span><b>${Math.round(r.carico)} UA</b></div>` : ''}
      ${r.peso ? `<div><span>Peso corporeo</span><b>${L.fmt(r.peso.da)} → ${L.fmt(r.peso.a)} kg</b></div>` : ''}
      <div><span>Record personali</span><b>${r.record.length}</b></div>
      ${r.fatica.length ? `<div><span>Settimane di fatica (escluse dai confronti)</span><b>${r.fatica.map(i => esc(lab[i])).join(', ')}</b></div>` : ''}
    </div>
    ${top.length ? `<div class="sez">I migliori progressi (1RM stimato, prima → ultima settimana)</div><div class="lst">${top.map(riga).join('')}</div>` : ''}
    ${giu.length ? `<div class="sez">Da tenere d'occhio</div><div class="lst">${giu.map(riga).join('')}</div>` : ''}
    <div class="btns"><button class="sec" data-a="vediSedute">Apri le sedute</button><button class="sec" data-a="tab" data-t="prog">Progressi</button></div>
    <div class="lista sola">${voce('riapriScheda', 'undo', 'Riapri la scheda', 'Continua ad allenarti con questo blocco', 'arancio')}</div>`;
}

// voce di un menu a lista: icona colorata, titolo, sottotitolo
const voce = (a, i, tit, sub, col) => `<button class="voce" data-a="${a}"><span class="vi ${col}">${ic(i)}</span><span class="vt"><b>${tit}</b><small>${sub}</small></span></button>`;

function renderPager() {
  const es = sed().esercizi;
  return `<div class="pager"><button class="nav" data-a="vai" data-i="${IDX - 1}" ${IDX <= 0 ? 'disabled' : ''}>‹</button>
    <div class="dots">${es.map((e, k) => {
      const ok = fatto(S, k, W), amezzo = !ok && aMeta(S, k, W);
      return `<button class="${ok ? 'f' : amezzo ? 'amezzo' : ''}${k === IDX ? ' cur' : ''}" data-a="vai" data-i="${k}">${ok ? '✓' : k + 1}</button>`;
    }).join('')}</div>
    <button class="nav" data-a="vai" data-i="${IDX + 1}" ${IDX >= es.length - 1 ? 'disabled' : ''}>›</button></div>`;
}

// kg e reps in due blocchi separati, ognuno con i suoi − e +: i tasti dei due campi non sono mai vicini
const pmBox = (tipo, inp) => `<div class="pm ${tipo}"><button data-a="pm" data-d="-1" tabindex="-1" aria-label="meno">−</button>${inp}<button data-a="pm" data-d="1" tabindex="-1" aria-label="più">+</button></div>`;
function rigaSerie(j, r, kgVal, kgPh, repVal, repPh) {
  return `<tr><td class="sn"><b>${j + 1}</b><small>${r ? (r.min === r.max ? r.min : r.min + '–' + r.max) : ''}</small></td>
    <td>${pmBox('kg', `<input inputmode="decimal" data-f="kg" value="${esc(kgVal)}" placeholder="${esc(kgPh)}">`)}</td>
    <td>${pmBox('rp', `<input inputmode="numeric" data-f="rp" data-j="${j}" value="${esc(repVal)}" placeholder="${esc(repPh)}">`)}</td></tr>`;
}
function rigaDrop(kgVal, kgPh, repVal, repPh) {
  return `<tr class="drop" data-drop="1"><td class="sn"><b>↳</b><small>drop</small></td>
    <td>${pmBox('kg', `<input inputmode="decimal" data-f="kg" value="${esc(kgVal)}" placeholder="${esc(kgPh)}">`)}</td>
    <td>${pmBox('rp', `<input inputmode="numeric" data-f="rp" value="${esc(repVal)}" placeholder="${esc(repPh)}">`)}</td></tr>`;
}

function renderEsercizio(k) {
  const sd = sed(), ex = sd.esercizi[k], cur = ex.weeks[W];
  const sg = L.suggerisci(ex, W, sd.settimane, fatica()); SUG = sg;
  const prev = L.compilate(ex, W)[0];
  const filled = !L.isEmpty(cur), bz = bozza(S, k, W);
  const ck = filled ? L.espandi(L.leggiKg(cur.peso).v, sg.n) : [];
  const cr = filled ? L.leggiReps(cur.reps).v : [];
  const n = Math.max(sg.n, cr.length, 1);
  const cdk = filled ? L.leggiDrop(cur.peso, L.toNum) : [], cdr = filled ? L.leggiDrop(cur.reps, Number) : [];
  const pdk = prev ? L.leggiDrop(prev.peso, L.toNum) : [], pdr = prev ? L.leggiDrop(prev.reps, Number) : [];
  let rows = '';
  if (bz) {                                       // a metà: le righe tornano come le hai lasciate
    let j = 0;
    bz.righe.forEach(r => {
      if (r.drop) { rows += rigaDrop(r.kg, r.ph, r.rp, ''); return; }
      rows += rigaSerie(j, sg.rs[j], r.kg, sg.kg[j] != null ? L.fmt(sg.kg[j]) : '', r.rp, sg.reps[j] ?? ''); j++;
    });
  } else for (let j = 0; j < n; j++) {
    const sk = sg.kg[j] != null ? L.fmt(sg.kg[j]) : '';
    const kv = filled && j < cr.length ? L.fmtKg(ck[j]) : sk;     // serie non fatte: kg già pronti col suggerito
    rows += rigaSerie(j, sg.rs[j], kv, sk, filled ? (cr[j] ?? '') : '', sg.reps[j] ?? '');
    // drop già salvati, oppure riproposti come la volta prima
    const dk = filled ? (cdk[j] || []) : (pdk[j] || []), dr = filled ? (cdr[j] || []) : [], dp = pdr[j] || [];
    for (let d = 0; d < Math.max(dk.length, dr.length); d++)
      rows += rigaDrop(L.fmtKg(dk[d]), pdk[j] && pdk[j][d] != null ? L.fmt(pdk[j][d]) : '', dr[d] ?? '', dp[d] ?? '');
    // il PT ha scritto "drop" nel target → 2 righe drop pronte sull'ultima serie (−20%, −40%)
    if (j === n - 1 && /drop/i.test(cur.target || '') && !dk.length && !dr.length) {
      const base = L.toNum(kv) || sg.kg[j];
      L.dropProposti(base).forEach(p => rows += rigaDrop('', p != null ? L.fmt(p) : '', '', ''));
    }
  }
  const tr = sg.trend == null ? '' :
    `<span class="trend ${sg.trend > 0.5 ? 'pos' : sg.trend < -0.5 ? 'neg' : ''}">1RM ${sg.trend > 0 ? '+' : ''}${sg.trend.toFixed(1).replace('.', ',')}%</span>`;
  const rec = ex.rec ? recLabel(ex.rec) : '2:00', nota = (bz ? bz.nota : cur.nota) || '';
  return `<div class="card" id="card">
    <div class="t"><b>${esc(ex.nome)}</b><span class="target">${esc(cur.target || '')}</span></div>
    <div class="meta"><span>${esc(ex.zona)}</span>${tr}${filled && L.isRecord(ex, W, sd.settimane) ? `<span class="pr">${ic('trophy')} Record</span>` : ''}</div>
    <div class="rec">Recupero <b>${esc(ex.rec ? recLabel(ex.rec) : '–')}</b><button class="rt" id="rt" data-a="recT">${ic('timer')}<span>${rec}</span></button></div>
    ${prev ? `<div class="prev">${esc(sd.settimane[prev.i])}: <span>${esc(prev.peso || '–')} kg × ${esc(prev.reps || '–')}</span>${prev.nota ? ' · ' + esc(prev.nota) : ''}</div>` : ''}
    <div class="sug ${sg.cls}">${sg.righe.join('<br>')}${sg.nota ? `<div class="x">${sg.nota}</div>` : ''}</div>
    ${sg.alert ? `<div class="alert">${sg.alert}</div>` : ''}
    <table class="serie"><thead><tr><th>Serie</th><th>Kg</th><th>Reps</th></tr></thead><tbody id="tb">${rows}</tbody></table>
    <div class="btns mini">
      <button data-a="addSet">${ic('plus')} Serie</button>
      <button data-a="addDrop">${ic('plus')} Drop</button>
      <button data-a="delSet">− Riga</button>
    </div>
    <input class="nota" id="nota" value="${esc(nota)}" placeholder="Nota (RIR, sensazioni…)">
    <div class="chips">${NOTE_RAPIDE.map(t => `<button class="${nota.includes(t) ? 'on' : ''}" data-a="chip" data-n="${t}">${t}</button>`).join('')}</div>
    <div class="btns">
      <button class="ok2" data-a="comeSug">${ic('check')} Come suggerito</button>
      <button class="save" data-a="save">Salva</button>
    </div>
    <div class="st" id="st">${MSG || (bz ? 'In corso: finisci le serie, oppure tocca Salva se ti fermi qui' : filled ? '✓ Fatto: ' + esc(cur.peso) + ' kg × ' + esc(cur.reps) : '')}</div>
  </div>`;
}

// colore reps: rosso sotto il range, blu dentro, verde al massimo
function colora(el) {
  const r = SUG && SUG.rs[el.dataset.j];
  el.classList.remove('ok', 'top', 'low');
  const v = parseInt(el.value, 10);
  if (!r || isNaN(v)) return;
  el.classList.add(v >= r.max ? 'top' : v >= r.min ? 'ok' : 'low');
}

// ---------- salvataggio di un esercizio ----------
function leggiRighe() {
  return [...$('#tb').rows].map(tr => {
    const kIn = tr.querySelector('[data-f=kg]');
    return { grezzo: kIn.value.trim(), ph: kIn.placeholder, kg: kIn.value.trim() || (tr.dataset.drop ? kIn.placeholder : ''), rp: tr.querySelector('[data-f=rp]').value.trim(), drop: !!tr.dataset.drop };
  });
}
function salva(auto) {
  if (!$('#tb')) return false;
  const sd = sed(), ex = sd.esercizi[IDX];
  const righe = leggiRighe(), r = L.componi(righe), nota = $('#nota').value.trim(), kb = chiaveB(S, IDX, W);
  const tieni = () => { BOZZE[kb] = { s: S, e: IDX, w: W, t: Date.now(), nota, righe: righe.map(x => ({ kg: x.grezzo, ph: x.ph, rp: x.rp, drop: x.drop })) }; salvaBozze(); };
  // salvataggio automatico con serie ancora da fare: sul foglio va quello che c'è, ma l'esercizio resta aperto
  const parziale = auto && L.mancanoReps(righe) && (L.isEmpty(ex.weeks[W]) || !!bozza(S, IDX, W));
  if (r.err) {
    if (auto) { if (parziale || !/almeno/.test(r.err)) tieni(); DIRTY = false; return true; }   // niente da mandare al foglio, ma non si perde
    $('#st').innerHTML = `<span class="err">${esc(r.err)}</span>`;
    return false;
  }
  if (parziale) tieni(); else if (BOZZE[kb]) { delete BOZZE[kb]; salvaBozze(); }
  accoda({ t: 'entry', s: S, e: IDX, w: W, nome: ex.nome, peso: r.peso, reps: r.reps, nota });
  DIRTY = false;
  const st = D().stato;
  if (st.saltata && st.saltata.s === S && st.saltata.w === W && completa(S, W)) accoda({ t: 'saltata', s: S, w: W, on: false });
  if (parziale) { MSG = ''; return true; }
  MSG = `✓ Salvato: ${esc(r.peso)} kg × ${esc(r.reps)}` + (L.isRecord(ex, W, sd.settimane) ? ` · <b class="pr">${ic('trophy')} Nuovo record!</b>` : '');
  return true;
}
// salva se modificato (cambio esercizio, cambio pagina, app chiusa)
function flush() { if (DIRTY) salva(true); }

function prossimo() {
  const es = sed().esercizi;
  let nx = es.findIndex((_, i) => i > IDX && !fatto(S, i, W));
  if (nx < 0) nx = es.findIndex((_, i) => !fatto(S, i, W));
  return nx;
}

function vai(k) {
  const n = sed().esercizi.length;
  if (k < 0 || k >= n || k === IDX) return;
  flush(); recStop(); MSG = '';
  IDX = k; renderOggi(); inCima();
  const c = $('#card'); if (c) c.classList.add('entra');
}

// ---------- seduta ----------
function salvaSessione() {
  const g = id => $(id).value.trim().replace(',', '.');
  const d = { sonno: g('#s_sonno'), rpe: g('#s_rpe'), durata: g('#s_dur'), peso: g('#s_peso') };
  const lim = { sonno: [0, 24], rpe: [0, 10], durata: [0, 600], peso: [20, 400] };
  for (const k of Object.keys(d)) {
    if (d[k] === '') continue;
    const v = Number(d[k]);
    if (isNaN(v) || v < lim[k][0] || v > lim[k][1]) { MSGSESS = `<span class="err">${k === 'rpe' ? 'RPE da 0 a 10' : 'Valore non valido: ' + k}</span>`; renderOggi(); return; }
  }
  flush();
  accoda({ t: 'sess', s: S, w: W, d });
  MSGSESS = '✓ Dati seduta salvati'; MENU = false; renderOggi();
}

// ---------- cronometro seduta ----------
let TINT = null;
const hms = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
function drawTimer() {
  clearInterval(TINT); TINT = null;
  const el = $('#tbar'); if (!el || !TIMER) return;
  const sd = D().sedute[TIMER.s] || {};
  el.innerHTML = `<span class="tt" id="tt"></span><button class="tx" data-a="vaiTimer">${esc(sd.id || '')}</button><button class="stop" data-a="stopT" aria-label="Stop">${ic('stop')}</button>`;
  const tick = () => { if (!TIMER) return; const v = hms(Date.now() - TIMER.t); ['#tt', '#tt2'].forEach(id => { const t = $(id); if (t) t.textContent = v; }); };
  tick(); TINT = setInterval(tick, 1000);
}
async function startT() { flush(); TIMER = { t: Date.now(), s: S, w: W }; await scrivi('timer', TIMER); render(); }
async function stopT() {
  if (!TIMER) return;
  flush();
  const t = TIMER, min = Math.max(1, Math.round((Date.now() - t.t) / 60000));
  TIMER = null; await scrivi('timer', null);
  accoda({ t: 'sess', s: t.s, w: t.w, d: { durata: String(min) } });
  S = t.s; W = t.w;
  MSGSESS = `✓ Durata salvata: ${min} min` + riepilogo(t.s, t.w, min);
  render();
}
// quanti esercizi sono saliti / uguali / scesi + carico della seduta
function riepilogo(s, w, min) {
  const sd = D().sedute[s];
  let su = 0, ug = 0, giu = 0;
  sd.esercizi.forEach((_, k) => {
    const r = L.confronta(sd, k, w, fatica()); if (!r || r.d == null) return;
    if (r.d > 1 || r.salita) su++; else if (r.d < -1) giu++; else ug++;
  });
  const rpe = L.toNum(((sd.sessione || [])[w] || {}).rpe);
  return `<div class="riep">Rispetto alla volta prima: <b class="verde">↑ ${su}</b> · <b>= ${ug}</b> · <b class="rosso">↓ ${giu}</b>` +
    (rpe ? `<br>Carico seduta (sRPE): <b>${L.fmt(rpe)} × ${min} = ${Math.round(rpe * min)} UA</b>` : '<br>Inserisci l\'RPE della seduta per il carico (sRPE).') + '</div>';
}

// ---------- mini cronometro di recupero ----------
function recSec(s) {
  s = String(s || '');
  const m = s.match(/(\d+)\s*'/), sec = s.match(/(\d+)\s*(?:"|''|”)/);
  return (m ? +m[1] * 60 : 0) + (sec ? +sec[1] : 0);
}
const mmss = t => Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
function recLabel(s) { const t = recSec(s); return t ? mmss(t) : s; }
// Il suono NON parte da un timer JavaScript (in background si ferma e ripartirebbe in ritardo): i 3 bip si
// prenotano subito sull'orologio audio. Se quell'orologio si è fermato (app in background) si riprenotano
// sull'ora vera; se il recupero è già finito si annullano: meglio niente suono che un suono a caso.
let AC = null;
let BIP = null;                // bip prenotati { t: ora di AC, suoni: [oscillatori] }
function preparaAudio() {      // iPhone: l'audio si sblocca solo con un tocco → si prepara quando avvii il recupero
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'transient';   // sopra la musica, senza fermarla
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    AC.resume().catch(() => {});
    nota(AC.currentTime, 0.01, 0);
  } catch (e) {}
}
function nota(t, durata, vol) {
  const o = AC.createOscillator(), g = AC.createGain();
  o.frequency.value = 880; g.gain.value = vol; o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + durata);
  return o;
}
function annullaBip() {
  if (BIP) BIP.suoni.forEach(o => { try { o.stop(); o.disconnect(); } catch (e) {} });
  BIP = null;
}
// tiene i bip prenotati esattamente su RT.end
function allineaBip() {
  if (!RT || !AC) return;
  const manca = (RT.end - Date.now()) / 1000, t = AC.currentTime + manca;
  if (manca <= 0) {                                        // finito: se i bip dovevano già suonare e non l'hanno fatto, via
    if (BIP && BIP.t - t > 0.3) annullaBip();
    return;
  }
  if (AC.state !== 'running') AC.resume().catch(() => {});
  if (BIP && Math.abs(BIP.t - t) < 0.1) return;
  annullaBip();
  try { BIP = { t, suoni: [0, 0.3, 0.6].map(d => nota(t + d, 0.18, 0.6)) }; } catch (e) {}
}
// durante il recupero lo schermo resta acceso: con lo schermo bloccato iOS ferma l'app e il suono non parte
let LUCE = null;
async function tieniAcceso() {
  if (LUCE || !navigator.wakeLock || document.visibilityState !== 'visible') return;
  try {
    const l = await navigator.wakeLock.request('screen');
    if (!RT || RT.done || LUCE) { l.release(); return; }
    LUCE = l; l.addEventListener('release', () => { if (LUCE === l) LUCE = null; });
  } catch (e) {}
}
function lasciaSpegnere() { const l = LUCE; LUCE = null; if (l) l.release().catch(() => {}); }

const chiaveRec = () => SY.demo ? 'recupero-demo' : 'recupero';
function recT() {
  if (RT) { recStop(); return; }                // secondo tocco = stop
  preparaAudio();
  const t = recSec(sed().esercizi[IDX].rec) || 120;
  recAvvia(Date.now() + t * 1000);
  scrivi(chiaveRec(), { end: RT.end, scheda: D().scheda, s: S, e: IDX, w: W }).catch(() => {});
}
function recAvvia(end) {
  RT = { end, int: setInterval(recTick, 250), done: end <= Date.now() };
  if (!RT.done) tieniAcceso();
  recTick();
}
// iOS ha chiuso l'app durante il recupero: si riprende dal tempo giusto (dopo 5 min dalla fine non serve più)
function recRiprendi(r) {
  if (!r) return;
  if (r.scheda !== D().scheda || Date.now() - r.end > 300000 || !D().sedute[r.s]?.esercizi[r.e]?.weeks[r.w]) { scrivi(chiaveRec(), null).catch(() => {}); return; }
  S = r.s; W = r.w; IDX = r.e;
  render();
  if ($('#rt')) recAvvia(r.end);
}
function recTick() {
  const b = $('#rt'); if (!RT) return;
  if (!b) { recStop(); return; }
  allineaBip();
  const ms = RT.end - Date.now();
  if (ms > 0) { b.className = 'rt run'; b.innerHTML = ic('timer') + '<span>' + mmss(Math.ceil(ms / 1000)) + '</span>'; return; }
  b.className = 'rt go'; b.innerHTML = '<span>VAI +' + mmss(Math.floor(-ms / 1000)) + '</span>';
  if (!RT.done) {
    RT.done = true;
    lasciaSpegnere();
    if (ms > -1500) try { navigator.vibrate && navigator.vibrate([300, 150, 300]); } catch (e) {}
  }
}
function recStop() {
  if (!RT) return;
  clearInterval(RT.int); RT = null;
  annullaBip(); lasciaSpegnere();
  scrivi(chiaveRec(), null).catch(() => {});
  const b = $('#rt'), ex = sed().esercizi[IDX];
  if (b && ex) { b.className = 'rt'; b.innerHTML = ic('timer') + '<span>' + (ex.rec ? recLabel(ex.rec) : '2:00') + '</span>'; }
}
// app riaperta: subito il tempo giusto, senza aspettare il prossimo giro
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !RT) return;
  recTick();
  if (RT && !RT.done) tieniAcceso();
});
// dopo una riapertura l'audio è di nuovo bloccato: basta un tocco qualsiasi per riaverlo
document.addEventListener('click', () => { if (RT && !RT.done && (!AC || AC.state !== 'running')) { preparaAudio(); allineaBip(); } }, true);

// ---------- PROGRESSI ----------
function lineaSVG(pts, n, o = {}) {
  const W_ = 330, H = o.h || 140, Lf = 34, R = 10, T = 18, B = 24, col = o.col || '#30d158';
  if (pts.length < 2) return '<div class="nota2">Servono almeno 2 settimane con dati.</div>';
  const ys = pts.map(p => p.v), lo = Math.min(...ys) * 0.95, hi = Math.max(...ys) * 1.05;
  const x = i => Lf + (W_ - Lf - R) * (i / Math.max(1, n - 1));
  const y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  let s = `<svg viewBox="0 0 ${W_} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  [lo, (lo + hi) / 2, hi].forEach(v => s += `<line x1="${Lf}" x2="${W_ - R}" y1="${y(v)}" y2="${y(v)}" stroke="#2a2a2e"/><text x="${Lf - 5}" y="${y(v) + 4}" fill="#8e8e93" font-size="10" text-anchor="end">${o.dec ? v.toFixed(1).replace('.', ',') : Math.round(v)}</text>`);
  (o.lab || []).forEach((l, i) => s += `<text x="${x(i)}" y="${H - 6}" fill="#8e8e93" font-size="9" text-anchor="middle">${/scarico/i.test(l) ? 'S' : 'W' + (i + 1)}</text>`);
  s += `<polyline points="${pts.filter(p => !p.sc).map(p => x(p.i) + ',' + y(p.v)).join(' ')}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round"/>`;
  pts.forEach(p => s += `<circle cx="${x(p.i)}" cy="${y(p.v)}" r="4.5" fill="${p.sc ? '#0b0b0c' : col}" stroke="${p.sc ? '#bf5af2' : col}" stroke-width="2" opacity="${p.man ? .45 : 1}"/>` +
    (p.lab != null ? `<text x="${x(p.i)}" y="${y(p.v) - 9}" fill="#f5f5f7" font-size="10" font-weight="700" text-anchor="middle">${p.lab}</text>` : ''));
  return s + '</svg>';
}
function barreSVG(vals, lab, evid) {
  const W_ = 330, H = 150, Lf = 34, R = 10, T = 18, B = 24;
  const mx = Math.max(1, ...vals.map(v => v || 0)) * 1.1, bw = (W_ - Lf - R) / vals.length;
  let s = `<svg viewBox="0 0 ${W_} ${H}" xmlns="http://www.w3.org/2000/svg">`;
  [0, mx / 2, mx].forEach(v => { const yy = T + (H - T - B) * (1 - v / mx); s += `<line x1="${Lf}" x2="${W_ - R}" y1="${yy}" y2="${yy}" stroke="#2a2a2e"/><text x="${Lf - 5}" y="${yy + 4}" fill="#8e8e93" font-size="10" text-anchor="end">${Math.round(v)}</text>`; });
  vals.forEach((v, i) => {
    const hh = (H - T - B) * ((v || 0) / mx), xx = Lf + i * bw + bw * 0.18;
    s += `<rect x="${xx}" y="${H - B - hh}" width="${bw * 0.64}" height="${hh}" rx="5" fill="${i === evid ? '#30d158' : '#3a3a3f'}"/>` +
      (v ? `<text x="${xx + bw * 0.32}" y="${H - B - hh - 5}" fill="#f5f5f7" font-size="10" text-anchor="middle">${Math.round(v)}</text>` : '') +
      `<text x="${xx + bw * 0.32}" y="${H - 6}" fill="#8e8e93" font-size="9" text-anchor="middle">${/scarico/i.test(lab[i]) ? 'S' : 'W' + (i + 1)}</text>`;
  });
  return s + '</svg>';
}
function renderProg() {
  const sedute = D().sedute, lab = sedute[0].settimane, n = lab.length;
  let su = 0, ug = 0, giu = 0, st = 0, righe = '';
  sedute.forEach((sd, s) => {
    let blocco = '';
    sd.esercizi.forEach((ex, k) => {
      const r = L.confronta(sd, k, W, fatica()); if (!r) return;
      const e = L.esito(r);
      const b = { st: '<span class="badge b-st">⏸ stallo</span>', nuovo: '<span class="badge b-eq">nuovo</span>',
        up: `<span class="badge b-up">↑ ${r.salita && !(r.d > 1) ? '+' + L.fmtKg(r.salita) + ' kg' : r.d?.toFixed(0) + '%'}</span>`, dn: `<span class="badge b-dn">↓ ${Math.abs(r.d || 0).toFixed(0)}%</span>`,
        eq: '<span class="badge b-eq">= stabile</span>', fat: '<span class="badge b-fat">fatica</span>' }[e];
      if (e === 'fat') ug++; else if (e === 'st') st++; else if (e === 'up') su++; else if (e === 'dn') giu++; else if (e === 'eq') ug++;
      const id = s + '_' + k, aperto = GRAF.has(id);
      const pr = L.isRecord(ex, W, sd.settimane) ? ` <span class="pr">${ic('trophy')}</span>` : '';
      blocco += `<div class="li" data-a="graf" data-id="${id}"><div class="n"><b>${esc(ex.nome)}${pr}</b><span>${esc(r.cur.peso)} kg × ${esc(r.cur.reps)}${r.man ? ' · scritto a mano' : ''}</span></div>${b}</div>` +
        (aperto ? `<div class="lgx">${lineaSVG(L.serie1RM(sd, k, fatica()), sd.settimane.length, { lab: sd.settimane })}
          <div class="nota2">Linea = 1RM stimato · numero = peso più alto · viola = scarico · sbiadito = scritto a mano</div></div>` : '');
    });
    if (blocco) righe += `<div class="sez">Seduta ${esc(sd.id)} · ${esc(sd.focus)}</div><div class="lst">${blocco}</div>`;
  });
  const carico = L.caricoSettimanale(sedute), rc = L.rapportoCarico(carico, W);
  const zona = { rosso: '🔴 salto troppo grande: rischio sovraccarico', arancio: '🟠 carico in salita, occhio al recupero', verde: '🟢 zona giusta', basso: '⚪ settimana leggera' }[rc.zona] || '';
  const sonno = L.sonnoMedio(sedute), peso = L.pesoCorporeo(sedute);
  $('#main').innerHTML = `
    <div class="sez">${esc(lab[W])}${L.isScaricoLabel(lab[W]) ? ' (scarico)' : fatica().has(W) ? ' (fatica)' : ''} · rispetto alla settimana prima</div>
    ${fatica().has(W) ? `<div class="avviso"><b>${ic('batt')} Settimana di fatica</b><span>Carichi più bassi previsti: i cali di questa settimana non contano.</span></div>` : ''}
    <div class="kpi"><div><b class="verde">${su}</b><span>↑ migliorati</span></div><div><b>${ug}</b><span>= stabili</span></div><div><b class="rosso">${giu}</b><span>↓ calati</span></div></div>
    ${st ? `<div class="nota2">⏸ ${st} ${st === 1 ? 'esercizio fermo' : 'esercizi fermi'} da 3 sedute.</div>` : ''}
    ${righe || '<div class="vuoto">Nessun esercizio compilato in questa settimana.</div>'}
    ${righe ? '<div class="nota2">Tocca un esercizio per il grafico del 1RM.</div>' : ''}
    <div class="sez">Carico settimanale (sRPE = RPE × minuti)</div>
    <div class="box">${carico.some(Boolean) ? barreSVG(carico, lab, W) : '<div class="nota2">Inserisci RPE e durata nelle sedute per vedere il carico.</div>'}
      ${rc.r != null ? `<div class="nota2">Questa settimana: <b>${Math.round(carico[W])} UA</b> · rapporto con la media delle ultime 4: <b>${rc.r.toFixed(2).replace('.', ',')}</b> → ${zona}</div>` : ''}</div>
    <div class="sez">Sonno medio (h)</div>
    <div class="box">${lineaSVG(sonno.map((v, i) => v != null ? { i, v, lab: v.toFixed(1).replace('.', ',') } : null).filter(Boolean), n, { lab, col: '#0a84ff', dec: true, h: 120 })}</div>
    <div class="sez">Peso corporeo (kg)</div>
    <div class="box">${lineaSVG(peso.map((v, i) => v != null ? { i, v, lab: L.fmt(v) } : null).filter(Boolean), n, { lab, col: '#bf5af2', dec: true, h: 120 })}</div>`;
}

// ---------- STORICO ----------
function renderStor() {
  const sedute = D().sedute, lab = sedute[0].settimane, carico = L.caricoSettimanale(sedute);
  const cella = (s, w) => {
    const n = sedute[s].esercizi.length, f = fatti(s, w), ok = completa(s, w);
    const cls = f === n ? 'f' : ok ? 'c' : f ? 'p' : '';
    return `<button class="${cls}" data-a="apriDa" data-s="${s}" data-w="${w}">${f === n ? '✓' : f ? f + '/' + n : '–'}</button>`;
  };
  $('#main').innerHTML = `<div class="box"><table class="grid"><tr><th></th>${sedute.map(s => `<th>${esc(s.id)}<br><span>${esc(s.focus)}</span></th>`).join('')}<th>sRPE</th></tr>
    ${lab.map((l, w) => `<tr class="${conclusa() && w > conclusa().w ? 'off' : ''}"><td>${esc(l)}</td>${sedute.map((_, s) => `<td>${cella(s, w)}</td>`).join('')}<td class="ua">${carico[w] ? Math.round(carico[w]) : ''}</td></tr>`).join('')}
    </table></div>
    <div class="nota2">✓ completa · 3/7 iniziata · – non fatta. Tocca una casella per aprire quella seduta.</div>
    <div class="sez">Scheda</div>
    <div class="lista sola">${conclusa()
      ? voce('vediFine', 'flag', `Conclusa a ${esc(lab[conclusa().w])}`, 'Apri il riepilogo del blocco', 'verde') + voce('riapriScheda', 'undo', 'Riapri la scheda', 'Continua ad allenarti con questo blocco', 'arancio')
      : voce('piuSett', 'plus', `Aggiungi una settimana (WEEK ${lab.length + 1})`, 'Copia i target dell\'ultima settimana normale', 'blu') + voce('concludi', 'flag', 'Termina qui e concludi la scheda', 'Riepilogo del blocco, da mandare al PT', 'verde')}</div>`;
}

// ================= AZIONI =================
const AZ = {
  pickS(b) { VEDI = true; flush(); recStop(); MSG = ''; MSGSESS = ''; S = +b.dataset.i; const m = bozzaRecente(S); W = m ? m.w : L.primaSettimanaLibera(D().sedute, S, chiuse()); IDX = m ? m.e : primoNonFatto(S, W); render(); inCima(); },
  pickW(b) { VEDI = true; flush(); recStop(); MSG = ''; MSGSESS = ''; W = +b.dataset.i; IDX = primoNonFatto(S, W); render(); inCima(); },
  vai(b) { vai(+b.dataset.i); },
  menu() { MENU = !MENU; const m = document.querySelector('.smenu'); if (m) m.hidden = !MENU; const b = document.querySelector('.sess .menu'); if (b) b.innerHTML = ic(MENU ? 'close' : 'menu'); },
  pm(b) {
    const inp = b.parentNode.querySelector('input'), dir = +b.dataset.d;
    try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
    const base = inp.value.trim() || inp.placeholder;
    if (inp.dataset.f === 'kg') { const v = L.toNum(base) || 0; inp.value = L.fmtKg(Math.max(0, v + dir * L.incremento(v || 1))); }
    else { const v = parseInt(base, 10) || 0; inp.value = Math.max(0, v + dir); colora(inp); }
    DIRTY = true;
  },
  chip(b) {
    const inp = $('#nota'), t = b.dataset.n;
    let parti = inp.value.split('·').map(x => x.trim()).filter(Boolean);
    if (parti.includes(t)) parti = parti.filter(x => x !== t);
    else { if (/^RIR/.test(t)) parti = parti.filter(x => !/^RIR/.test(x)); parti.push(t); }
    inp.value = parti.join(' · ');
    document.querySelectorAll('.chips button').forEach(x => x.classList.toggle('on', parti.includes(x.dataset.n)));
    DIRTY = true;
  },
  addSet() {
    const tb = $('#tb'), m = [...tb.rows].filter(r => !r.dataset.drop), j = m.length;
    const last = j ? m[j - 1].querySelector('[data-f=kg]') : null;
    tb.insertAdjacentHTML('beforeend', rigaSerie(j, SUG.rs[j], last ? last.value : '', last ? (last.value || last.placeholder) : '', '', ''));
  },
  addDrop() {
    const tb = $('#tb'), last = tb.rows[tb.rows.length - 1];
    const lk = last ? L.toNum(last.querySelector('[data-f=kg]').value || last.querySelector('[data-f=kg]').placeholder) : null;
    tb.insertAdjacentHTML('beforeend', rigaDrop('', lk ? L.fmt(L.aStep(lk * 0.8)) : '', '', ''));
  },
  delSet() { const tb = $('#tb'); if (tb.rows.length > 1) { tb.deleteRow(-1); DIRTY = true; } },
  comeSug() {
    document.querySelectorAll('#tb input').forEach(inp => {
      if (inp.value.trim() || !inp.placeholder) return;
      inp.value = inp.dataset.f === 'rp' ? (String(inp.placeholder).match(/\d+/) || [''])[0] : inp.placeholder;
    });
    AZ.save();
  },
  save() {
    if (!salva(false)) return;
    recStop();
    const nx = prossimo();
    if (nx >= 0 && nx !== IDX) { const m = MSG; IDX = nx; renderOggi(); MSG = ''; flash(m); inCima(); }
    else { renderOggi(); MSG = ''; }
  },
  recT() { recT(); },
  startT() { startT(); },
  stopT() { stopT(); },
  vaiTimer() { if (!TIMER) return; VEDI = true; flush(); TAB = 'oggi'; S = TIMER.s; W = TIMER.w; IDX = primoNonFatto(S, W); render(); },
  saveSess() { salvaSessione(); },
  chiudiQui() {
    if (!confirm(`Chiudere la Seduta ${sed().id} (${sed().settimane[W]}) qui? La prossima volta si apre la seduta successiva.`)) return;
    flush(); accoda({ t: 'chiusa', s: S, w: W, on: true }); MSGSESS = '✓ Seduta chiusa qui'; render();
  },
  riapri() { flush(); accoda({ t: 'chiusa', s: S, w: W, on: false }); MSGSESS = ''; render(); },
  saltata() {
    if (!confirm(`Segnare la Seduta ${sed().id} (${sed().settimane[W]}) come da recuperare?`)) return;
    flush(); accoda({ t: 'saltata', s: S, w: W, on: true }); MENU = false; render();
  },
  vaiSalt() { VEDI = true; const st = D().stato.saltata; if (!st) return; flush(); S = st.s; W = st.w; IDX = primoNonFatto(S, W); render(); inCima(); },
  annullaSalt() {
    if (!confirm('Togliere la seduta da recuperare?')) return;
    flush(); const st = D().stato.saltata; accoda({ t: 'saltata', s: st.s, w: st.w, on: false }); render();
  },
  svuota() {
    if (!confirm(`Cancellare tutti i dati della Seduta ${sed().id} · ${sed().settimane[W]}?\nPesi, reps, note, sonno, RPE e durata di quella seduta.`)) return;
    sed().esercizi.forEach((_, e) => delete BOZZE[chiaveB(S, e, W)]); salvaBozze();
    DIRTY = false; accoda({ t: 'svuota', s: S, w: W }); IDX = 0; MSGSESS = '✓ Seduta svuotata'; MENU = false; render();
  },
  concludi() {
    const w = L.ultimaSettimanaConDati(D().sedute);
    if (w < 0) return alert('Non hai ancora nessun allenamento in questa scheda.');
    const lab = D().sedute[0].settimane;
    if (!confirm(`Terminare qui la scheda ${D().scheda} e concluderla?\nL'ultima settimana sarà ${lab[w]}${w < lab.length - 1 ? ' (le settimane dopo non si fanno)' : ''}.\nI dati restano tutti sul foglio e puoi riaprirla quando vuoi.`)) return;
    flush(); recStop();
    if (TIMER) stopT();
    accoda({ t: 'conclusa', w, on: true, quando: Date.now() });
    VEDI = false; MENU = false; MSG = ''; MSGSESS = ''; TAB = 'oggi'; render(); inCima();
  },
  riapriScheda() {
    if (!confirm('Riaprire la scheda e continuare ad allenarti?')) return;
    accoda({ t: 'conclusa', w: 0, on: false }); VEDI = false; scegli(); render(); inCima();
  },
  fatica() {
    const on = !fatica().has(W), nome = sed().settimane[W];
    if (on && !confirm(`Segnare ${nome} come settimana di fatica?\nSuggerimenti circa −10%, nessuna progressione; i cali non contano e la settimana dopo riparte dai carichi di prima.`)) return;
    flush(); accoda({ t: 'fatica', w: W, on }); MENU = false; MSGSESS = on ? `${esc(nome)}: settimana di fatica` : ''; render();
  },
  piuSett() {
    const n = D().sedute[0].settimane.length + 1;
    if (!confirm(`Aggiungere WEEK ${n} al foglio?\nCopia i target dell'ultima settimana normale (il PT li può cambiare sul foglio).`)) return;
    flush();
    accoda({ t: 'settimana', w: 0, n });
    MSGSESS = `✓ WEEK ${n} aggiunta`; render();
  },
  async condividi(b) {
    const c = conclusa(), lab = D().sedute[0].settimane;
    const t = L.testoRiepilogo(D().scheda, lab, c.w, L.riepilogoScheda(D().sedute, c.w, chiuse(), fatica()));
    try { if (navigator.share) { await navigator.share({ text: t }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(t); b.textContent = '✓ Copiato: incollalo su WhatsApp'; } catch (e) { prompt('Copia il riepilogo:', t); }
  },
  vediSedute() { VEDI = true; scegli(); render(); inCima(); },
  vediFine() { flush(); recStop(); VEDI = false; render(); inCima(); },
  graf(b) { const id = b.dataset.id; GRAF.has(id) ? GRAF.delete(id) : GRAF.add(id); renderProg(); },
  apriDa(b) { VEDI = true; S = +b.dataset.s; W = +b.dataset.w; IDX = primoNonFatto(S, W); MSG = ''; MSGSESS = ''; tab('oggi'); },
  tab(b) { tab(b.dataset.t); },
  okRif() { SY.rifiutate = []; scrivi('rifiutate', []); drawSync(); },
  async salvaChiave() { const k = $('#kin').value.trim(); if (!/^[\w-]{32,}$/.test(k)) return alert('Chiave non valida'); await impostaChiave(k); location.reload(); },
  async incollaChiave() {
    let t = '';
    try { t = (await navigator.clipboard.readText()).trim(); } catch (e) {}
    const k = (t.match(/k=([\w-]{32,})/) || [])[1] || (/^[\w-]{32,}$/.test(t) ? t : '');
    if (!k) { $('#kst').innerHTML = '<span class="err">Negli appunti non c\'è una chiave: copiala di nuovo da Safari.</span>'; return; }
    await impostaChiave(k); location.reload();
  },
  async copiaChiave(b) {
    try { await navigator.clipboard.writeText(SY.chiave); b.textContent = '✓ Copiata'; }
    catch (e) { prompt('Copia questa chiave:', SY.chiave); }
  },
  senzaDemo() { location.href = location.pathname; },
  noGuida() { sessionStorage.setItem('guida-no', '1'); renderOggi(); },
};
function tab(t) { flush(); recStop(); TAB = t; render(); inCima(); }
function flash(m) { const st = $('#st'); if (st) { st.innerHTML = m + ' · prossimo esercizio'; st.classList.add('flash'); } }

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled) return;
  const f = AZ[b.dataset.a]; if (f) f(b, e);
});
document.addEventListener('input', e => {
  if (e.target.closest('#card')) { DIRTY = true; if (e.target.dataset.f === 'rp') colora(e.target); }
});
// tastiera aperta: la barra in basso si nasconde; quando si chiude, iOS può lasciare la pagina spostata → si rimette a posto
function tastiera() {
  const a = document.activeElement, on = !!a && a.tagName === 'INPUT';
  if (document.body.classList.contains('scrive') === on) return;
  document.body.classList.toggle('scrive', on);
  if (!on) window.scrollTo(0, 0);
}
const tastieraTra = () => setTimeout(tastiera, 80);       // passando da un campo all'altro non deve lampeggiare
document.addEventListener('focusin', tastiera);
document.addEventListener('focusout', tastieraTra);
document.addEventListener('click', tastieraTra);          // un campo tolto dallo schermo non sempre avvisa
if (window.visualViewport) visualViewport.addEventListener('resize', tastieraTra);

// salvataggio automatico quando l'app va in background o si chiude
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
window.addEventListener('pagehide', flush);

// scorri a destra / sinistra per cambiare esercizio
let TX = null, TY = null;
document.addEventListener('touchstart', e => {
  if (TAB !== 'oggi' || !e.target.closest('#card') || e.target.closest('input')) { TX = null; return; }
  TX = e.touches[0].clientX; TY = e.touches[0].clientY;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (TX == null) return;
  const dx = e.changedTouches[0].clientX - TX, dy = e.changedTouches[0].clientY - TY; TX = null;
  if (Math.abs(dx) > 70 && Math.abs(dy) < 50) vai(IDX + (dx < 0 ? 1 : -1));
}, { passive: true });

window.onerror = (m, s, l) => { const el = $('#main'); if (el) el.insertAdjacentHTML('afterbegin', `<div class="err">Errore: ${esc(m)} (riga ${l})</div>`); };

if ('serviceWorker' in navigator && !location.search.includes('nosw')) {
  // qui i file dell'app sono già tutti caricati: una versione nuova può prendere il posto della vecchia
  const attiva = w => { if (w && w.state === 'installed') w.postMessage('attiva'); };
  navigator.serviceWorker.register('./sw.js').then(reg => {
    attiva(reg.waiting);
    const segui = w => w && w.addEventListener('statechange', () => attiva(w));
    segui(reg.installing);
    reg.addEventListener('updatefound', () => segui(reg.installing));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  }).catch(() => {});
}
start();
