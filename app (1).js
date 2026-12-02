/* Clock — alarms, world clock, timers, stopwatch. No dependencies. */
(() => {
'use strict';

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const pad = (n, l = 2) => String(n).padStart(l, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = {
  get(k, d) { try { const v = localStorage.getItem('clock.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('clock.' + k, JSON.stringify(v)); } catch {} }
};

const app = $('#app');
const ICON = {
  play:  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  plus:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back:  '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 5H9l-6 7 6 7h12z"/><path d="m13 9 5 6M18 9l-5 6"/></svg>',
  sun:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  watch: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 1h6v2.2h-2.1v1.5A8 8 0 1 1 5 12.7a8 8 0 0 1 6-7.7V3.2H9zM12 7.5l-.9.2v5.3h1.8V7.7z"/></svg>'
};

/* ============================================================
   Audio / ringing
   ============================================================ */
let actx = null, ringTimer = null, ringing = false, ringKind = null;
function unlockAudio() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
  } catch {}
}
document.addEventListener('pointerdown', unlockAudio, { once: true });
function beep(freq = 880) {
  try {
    if (!actx) return;
    const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
    o.type = 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.32);
  } catch {}
}
function ringBurst() { beep(880); setTimeout(() => beep(1040), 220); if (navigator.vibrate) navigator.vibrate([200, 80, 200]); }
function startRing({ title, sub, snooze }) {
  if (ringing) return;
  ringing = true;
  $('#ringTitle').textContent = title;
  $('#ringSub').textContent = sub || '';
  $('#ringSnooze').hidden = !snooze;
  $('#ring').classList.add('show');
  ringBurst();
  ringTimer = setInterval(ringBurst, 1500);
}
function stopRing() {
  ringing = false;
  clearInterval(ringTimer);
  $('#ring').classList.remove('show');
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2400);
}

/* ============================================================
   Tabs + theme
   ============================================================ */
let tab = store.get('tab', 'alarms');
function applyTheme() {
  const theme = tab === 'timers' ? (timer.state === 'idle' ? 'timer-set' : 'timer-run') : tab;
  app.dataset.theme = theme;
  const meta = $('meta[name=theme-color]');
  if (meta) meta.content = app.classList.contains('immersive') ? cs.bg : (getComputedStyle(app).getPropertyValue('--bg').trim() || '#f8eefd');
}
function setTab(t) {
  tab = t; store.set('tab', t);
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + t));
  $$('.nav-btn').forEach(b => {
    const on = b.dataset.tab === t;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on);
  });
  const fab = $('#fab');
  fab.classList.toggle('hide', t !== 'alarms' && t !== 'world');
  fab.setAttribute('aria-label', t === 'world' ? 'Add city' : 'Add alarm');
  applyTheme();
  if (t === 'world') renderWorld(true);
  if (t === 'stopwatch') swLoop();
  if (t === 'clock') requestAnimationFrame(() => { layoutStage(); startCs(); });
}
$$('.nav-btn').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
$('#fab').addEventListener('click', () => tab === 'world' ? openCitySheet() : openEditor(null));

/* ============================================================
   Sheets
   ============================================================ */
function openSheet(id) { $('#scrim').classList.add('show'); $(id).classList.add('show'); }
function closeSheets() { $('#scrim').classList.remove('show'); $$('.sheet').forEach(s => s.classList.remove('show')); }
$('#scrim').addEventListener('click', closeSheets);
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheets(); });

/* ============================================================
   Alarms
   ============================================================ */
let alarms = store.get('alarms', [
  { id: 1, h: 6,  m: 40, days: [0,1,1,1,1,1,0], on: true,  name: '', vib: true },
  { id: 2, h: 7,  m: 15, days: [0,1,1,1,1,1,0], on: true,  name: '', vib: true },
  { id: 3, h: 8,  m: 0,  days: [0,0,1,0,0,1,0], on: false, name: '', vib: true }
]);
const saveAlarms = () => store.set('alarms', alarms);
const to12 = h => ({ h: h % 12 || 12, ap: h < 12 ? 'AM' : 'PM' });

function renderAlarms() {
  const grid = $('#alarmGrid');
  grid.innerHTML = '';
  alarms.sort((a, b) => a.h * 60 + a.m - (b.h * 60 + b.m));
  alarms.forEach(a => {
    const { h, ap } = to12(a.h);
    const card = document.createElement('div');
    card.className = 'alarm-card' + (a.on ? ' on' : '');
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `Alarm ${h}:${pad(a.m)} ${ap}`);
    card.innerHTML =
      `<div class="alarm-time"><span class="ah">${pad(h)}</span>
         <span class="am-col"><span class="amin">${pad(a.m)}</span><span class="aap">${ap}</span></span></div>
       <div class="alarm-foot">
         <span class="days">${'SMTWTFS'.split('').map((d, i) => `<i class="${a.days[i] ? 'd-on' : ''}">${d}</i>`).join('')}</span>
         <button class="switch" role="switch" aria-checked="${a.on}" aria-label="Alarm on or off"></button>
       </div>`;
    if (a.name) {
      const n = document.createElement('div');
      n.className = 'alarm-name'; n.textContent = a.name;
      card.appendChild(n);
    }
    $('.switch', card).addEventListener('click', e => {
      e.stopPropagation();
      a.on = !a.on; saveAlarms(); renderAlarms();
      if (a.on) toast(untilText(a));
    });
    card.addEventListener('click', () => openEditor(a));
    card.addEventListener('keydown', e => { if (e.key === 'Enter') openEditor(a); });
    grid.appendChild(card);
  });
  $('#alarmEmpty').hidden = alarms.length > 0;
}

function nextOccurrence(a) {
  const now = new Date();
  for (let k = 0; k < 8; k++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + k, a.h, a.m, 0, 0);
    if (d > now && (!a.days.some(Boolean) || a.days[d.getDay()])) return d;
  }
  return null;
}
function untilText(a) {
  const d = nextOccurrence(a);
  if (!d) return 'Alarm set';
  let mins = Math.ceil((d - new Date()) / 60000);
  const dd = Math.floor(mins / 1440); mins -= dd * 1440;
  const hh = Math.floor(mins / 60), mm = mins % 60;
  const parts = [];
  if (dd) parts.push(`${dd} day${dd > 1 ? 's' : ''}`);
  if (hh) parts.push(`${hh} hr`);
  if (mm) parts.push(`${mm} min`);
  return 'Alarm in ' + (parts.join(' ') || 'less than a minute');
}

/* ---- editor ---- */
let ed = null;
const face = $('#face');

function openEditor(a) {
  if (a) ed = { ...a, days: [...a.days] };
  else {
    const n = new Date();
    ed = { id: null, h: (n.getHours() + 1) % 24, m: 0, days: [0,0,0,0,0,0,0], on: true, name: '', vib: true };
  }
  ed.mode = 'h';
  $('#edName').value = ed.name || '';
  $('#edDelete').hidden = !a;
  $('#edVib').setAttribute('aria-pressed', !!ed.vib);
  buildDays();
  renderEditor(true);
  openSheet('#alarmSheet');
}
function buildDays() {
  const row = $('#dayRow');
  row.innerHTML = '';
  'SMTWTFS'.split('').forEach((d, i) => {
    const b = document.createElement('button');
    b.className = 'dchip' + (ed.days[i] ? ' on' : '');
    b.textContent = d;
    b.setAttribute('aria-label', ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][i]);
    b.addEventListener('click', () => { ed.days[i] = ed.days[i] ? 0 : 1; b.classList.toggle('on', !!ed.days[i]); });
    row.appendChild(b);
  });
}
function renderEditor(rebuild) {
  $('#edH').textContent = pad(ed.h % 12 || 12);
  $('#edM').textContent = pad(ed.m);
  $('#edH').classList.toggle('active', ed.mode === 'h');
  $('#edM').classList.toggle('active', ed.mode === 'm');
  $('#edAM').classList.toggle('active', ed.h < 12);
  $('#edPM').classList.toggle('active', ed.h >= 12);
  if (rebuild) buildFace(); else updateHand();
}
function buildFace() {
  face.innerHTML = '<svg viewBox="0 0 280 280"><line id="handLine" x1="140" y1="140" x2="140" y2="32"/><circle cx="140" cy="140" r="5" fill="#8a3b1e"/></svg>';
  for (let i = 1; i <= 12; i++) {
    const a = i * Math.PI / 6;
    const el = document.createElement('div');
    el.className = 'fnum';
    el.style.left = (140 + Math.sin(a) * 108) + 'px';
    el.style.top  = (140 - Math.cos(a) * 108) + 'px';
    el.textContent = ed.mode === 'h' ? i : pad((i * 5) % 60);
    face.appendChild(el);
  }
  const sel = document.createElement('div');
  sel.className = 'fsel'; sel.id = 'fsel';
  face.appendChild(sel);
  updateHand();
}
function updateHand() {
  const deg = ed.mode === 'h' ? (ed.h % 12) * 30 : ed.m * 6;
  const r = deg * Math.PI / 180;
  const x = 140 + Math.sin(r) * 108, y = 140 - Math.cos(r) * 108;
  const line = $('#handLine');
  line.setAttribute('x2', x); line.setAttribute('y2', y);
  const sel = $('#fsel');
  sel.style.left = x + 'px'; sel.style.top = y + 'px';
  sel.textContent = ed.mode === 'h' ? (ed.h % 12 || 12) : pad(ed.m);
}
function faceSet(e) {
  const r = face.getBoundingClientRect();
  const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  let a = Math.atan2(dx, -dy) * 180 / Math.PI;
  if (a < 0) a += 360;
  if (ed.mode === 'h') {
    const h12 = Math.round(a / 30) % 12;
    ed.h = h12 + (ed.h >= 12 ? 12 : 0);
  } else {
    ed.m = Math.round(a / 6) % 60;
  }
  renderEditor(false);
  $('#edH').textContent = pad(ed.h % 12 || 12);
  $('#edM').textContent = pad(ed.m);
}
let dragging = false;
face.addEventListener('pointerdown', e => { dragging = true; face.setPointerCapture(e.pointerId); faceSet(e); });
face.addEventListener('pointermove', e => { if (dragging) faceSet(e); });
face.addEventListener('pointerup', () => {
  if (!dragging) return;
  dragging = false;
  if (ed.mode === 'h') { ed.mode = 'm'; renderEditor(true); }
});
$('#edH').addEventListener('click', () => { ed.mode = 'h'; renderEditor(true); });
$('#edM').addEventListener('click', () => { ed.mode = 'm'; renderEditor(true); });
$('#edAM').addEventListener('click', () => { if (ed.h >= 12) ed.h -= 12; renderEditor(false); });
$('#edPM').addEventListener('click', () => { if (ed.h < 12) ed.h += 12; renderEditor(false); });
$('#edVib').addEventListener('click', e => {
  ed.vib = !ed.vib;
  e.currentTarget.setAttribute('aria-pressed', ed.vib);
  if (ed.vib && navigator.vibrate) navigator.vibrate(60);
});
$('#edSound').addEventListener('click', () => { unlockAudio(); beep(880); });
$('#edCancel').addEventListener('click', closeSheets);
$('#edDelete').addEventListener('click', () => {
  alarms = alarms.filter(x => x.id !== ed.id);
  saveAlarms(); renderAlarms(); closeSheets(); toast('Alarm deleted');
});
$('#edSave').addEventListener('click', () => {
  const a = { id: ed.id || Date.now(), h: ed.h, m: ed.m, days: ed.days, on: true, name: $('#edName').value.trim(), vib: ed.vib };
  alarms = ed.id ? alarms.map(x => x.id === ed.id ? a : x) : [...alarms, a];
  saveAlarms(); renderAlarms(); closeSheets(); toast(untilText(a));
});

/* ---- alarm checking ---- */
const fired = new Set();
let snoozeAt = null, snoozeInfo = null;
function checkAlarms() {
  const now = new Date();
  const stamp = `${now.toDateString()} ${now.getHours()}:${now.getMinutes()}`;
  alarms.forEach(a => {
    if (!a.on || a.h !== now.getHours() || a.m !== now.getMinutes()) return;
    const repeating = a.days.some(Boolean);
    if (repeating && !a.days[now.getDay()]) return;
    const key = a.id + stamp;
    if (fired.has(key)) return;
    fired.add(key);
    if (!repeating) { a.on = false; saveAlarms(); renderAlarms(); }
    const t = to12(a.h);
    snoozeInfo = { title: a.name || 'Alarm', sub: `${t.h}:${pad(a.m)} ${t.ap}` };
    startRing({ ...snoozeInfo, snooze: true }); ringKind = 'alarm';
  });
  if (snoozeAt && Date.now() >= snoozeAt && !ringing) {
    snoozeAt = null;
    startRing({ ...snoozeInfo, snooze: true }); ringKind = 'alarm';
  }
}
$('#ringStop').addEventListener('click', stopRing);
$('#ringSnooze').addEventListener('click', () => { stopRing(); snoozeAt = Date.now() + 10 * 60000; toast('Snoozed for 10 minutes'); });

/* ============================================================
   World clock
   ============================================================ */
const CITIES = [
  ['San Francisco','United States','America/Los_Angeles'],['New York','United States','America/New_York'],
  ['Chicago','United States','America/Chicago'],['Denver','United States','America/Denver'],
  ['Anchorage','United States','America/Anchorage'],['Honolulu','United States','Pacific/Honolulu'],
  ['Toronto','Canada','America/Toronto'],['Mexico City','Mexico','America/Mexico_City'],
  ['São Paulo','Brazil','America/Sao_Paulo'],['Buenos Aires','Argentina','America/Argentina/Buenos_Aires'],
  ['Reykjavik','Iceland','Atlantic/Reykjavik'],['London','United Kingdom','Europe/London'],
  ['Dublin','Ireland','Europe/Dublin'],['Lisbon','Portugal','Europe/Lisbon'],['Paris','France','Europe/Paris'],
  ['Berlin','Germany','Europe/Berlin'],['Madrid','Spain','Europe/Madrid'],['Rome','Italy','Europe/Rome'],
  ['Amsterdam','Netherlands','Europe/Amsterdam'],['Stockholm','Sweden','Europe/Stockholm'],
  ['Athens','Greece','Europe/Athens'],['Istanbul','Türkiye','Europe/Istanbul'],['Cairo','Egypt','Africa/Cairo'],
  ['Lagos','Nigeria','Africa/Lagos'],['Nairobi','Kenya','Africa/Nairobi'],['Johannesburg','South Africa','Africa/Johannesburg'],
  ['Moscow','Russia','Europe/Moscow'],['Dubai','United Arab Emirates','Asia/Dubai'],['Karachi','Pakistan','Asia/Karachi'],
  ['Delhi','India','Asia/Kolkata'],['Dhaka','Bangladesh','Asia/Dhaka'],['Bangkok','Thailand','Asia/Bangkok'],
  ['Jakarta','Indonesia','Asia/Jakarta'],['Singapore','Singapore','Asia/Singapore'],['Hong Kong','China','Asia/Hong_Kong'],
  ['Shanghai','China','Asia/Shanghai'],['Seoul','South Korea','Asia/Seoul'],['Tokyo','Japan','Asia/Tokyo'],
  ['Perth','Australia','Australia/Perth'],['Sydney','Australia','Australia/Sydney'],['Auckland','New Zealand','Pacific/Auckland']
].map(([n, c, tz]) => ({ n, c, tz }));

let cities = store.get('cities', ['America/Los_Angeles', 'Europe/London', 'Asia/Tokyo']
  .map(tz => CITIES.find(c => c.tz === tz)));
const saveCities = () => store.set('cities', cities);
const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

function zoned(tz, d = new Date()) {
  const o = {};
  new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
    .formatToParts(d).forEach(p => { o[p.type] = +p.value; });
  o.hour %= 24;
  return o;
}
const asUTC = z => Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute);
function offsetText(tz, now) {
  const diff = Math.round((asUTC(zoned(tz, now)) - asUTC(zoned(LOCAL_TZ, now))) / 60000);
  if (!diff) return 'Same time';
  const sign = diff < 0 ? '−' : '+', a = Math.abs(diff);
  const h = Math.floor(a / 60), m = a % 60;
  return `${sign}${h}${m ? ':' + pad(m) : ''} h`;
}
function timeText(z) {
  return `${z.hour % 12 || 12}:${pad(z.minute)}${z.hour < 12 ? 'am' : 'pm'}`;
}
let worldKey = '';
function renderWorld(force) {
  const now = new Date();
  const key = now.getHours() + ':' + now.getMinutes() + ':' + cities.map(c => c.tz).join();
  if (!force && key === worldKey) return;
  worldKey = key;

  let svg = '<svg class="clock" viewBox="0 0 300 300" role="img" aria-label="World clock"><circle class="face-bg" cx="150" cy="150" r="146"/>';
  for (let i = 1; i <= 12; i++) {
    const a = i * Math.PI / 6;
    if (i % 3 === 0) svg += `<text class="num" x="${150 + Math.sin(a) * 108}" y="${150 - Math.cos(a) * 108}" text-anchor="middle" dominant-baseline="central">${i}</text>`;
    else svg += `<circle class="dot" cx="${150 + Math.sin(a) * 112}" cy="${150 - Math.cos(a) * 112}" r="2.8"/>`;
  }
  let pills = '';
  cities.forEach(c => {
    const z = zoned(c.tz, now);
    const deg = ((z.hour % 12) + z.minute / 60) * 30, r = deg * Math.PI / 180;
    const w = c.n.length * 6.6 + 20, pr = Math.max(40, 134 - w / 2);
    const px = 150 + Math.sin(r) * pr, py = 150 - Math.cos(r) * pr;
    svg += `<line class="hand" x1="150" y1="150" x2="${px}" y2="${py}"/>`;
    let rot = deg - 90; if (deg > 180) rot += 180;
    pills += `<g transform="translate(${px} ${py}) rotate(${rot})"><rect class="pill-bg" x="${-w / 2}" y="-11" width="${w}" height="22" rx="11"/><text class="pill-tx" text-anchor="middle" dominant-baseline="central">${c.n}</text></g>`;
  });
  svg += pills + '<circle class="pin" cx="150" cy="150" r="5.5"/></svg>';
  $('#worldClock').innerHTML = svg;

  $('#cityList').innerHTML = cities.map((c, i) => {
    const z = zoned(c.tz, now);
    const day = z.hour >= 6 && z.hour < 18;
    return `<div class="city"><div class="ico">${day ? ICON.sun : ICON.moon}</div>
      <div><div class="name">${c.n}</div><div class="sub">${c.c} · ${offsetText(c.tz, now)}</div></div>
      <div class="time">${timeText(z)}</div>
      <button class="rm" data-i="${i}" aria-label="Remove ${c.n}">${ICON.close.replace('<svg', '<svg width="16" height="16"')}</button></div>`;
  }).join('');
}
$('#cityList').addEventListener('click', e => {
  const b = e.target.closest('.rm');
  if (!b) return;
  cities.splice(+b.dataset.i, 1); saveCities(); renderWorld(true);
});
function openCitySheet() {
  $('#citySearch').value = '';
  renderCityPick('');
  openSheet('#citySheet');
}
function renderCityPick(q) {
  q = q.trim().toLowerCase();
  $('#cityPick').innerHTML = CITIES
    .filter(c => !cities.some(x => x.tz === c.tz) && (c.n + ' ' + c.c).toLowerCase().includes(q))
    .map(c => `<button data-tz="${c.tz}"><span>${c.n}</span><small>${c.c}</small></button>`).join('')
    || '<p style="opacity:.6;padding:8px">No matches</p>';
}
$('#citySearch').addEventListener('input', e => renderCityPick(e.target.value));
$('#cityPick').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  cities.push(CITIES.find(c => c.tz === b.dataset.tz));
  saveCities(); renderWorld(true); closeSheets();
});

/* ============================================================
   Timers
   ============================================================ */
const timer = Object.assign({ state: 'idle', total: 0, endAt: 0, left: 0 }, store.get('timer', {}));
let tBuf = store.get('tbuf', '');
const saveTimer = () => store.set('timer', { state: timer.state, total: timer.total, endAt: timer.endAt, left: timer.left });
const bufSecs = () => { const s = tBuf.padStart(6, '0'); return +s.slice(0, 2) * 3600 + +s.slice(2, 4) * 60 + +s.slice(4, 6); };
const secsToBuf = n => { const h = Math.floor(n / 3600), m = Math.floor(n % 3600 / 60), s = n % 60; const v = h * 10000 + m * 100 + s; return v ? String(v) : ''; };

// keypad
$('#keypad').innerHTML = [1,2,3,4,5,6,7,8,9,'sp',0,'bk'].map(k =>
  k === 'sp' ? '<button class="spacer" tabindex="-1" aria-hidden="true"></button>'
  : k === 'bk' ? `<button class="back" data-k="bk" aria-label="Delete">${ICON.back}</button>`
  : `<button data-k="${k}">${k}</button>`).join('');
$('#keypad').addEventListener('click', e => {
  const b = e.target.closest('button[data-k]');
  if (!b) return;
  keyIn(b.dataset.k);
});
function keyIn(k) {
  if (k === 'bk') tBuf = tBuf.slice(0, -1);
  else if (tBuf.length < 6 && !(tBuf === '' && k === '0')) tBuf += k;
  store.set('tbuf', tBuf);
  renderSetup();
}
function renderSetup() {
  const s = tBuf.padStart(6, '0');
  const first = s.search(/[1-9]/);
  let html = '';
  for (let i = 0; i < 6; i++) {
    const dim = first === -1 || i < first;
    html += `<span class="${dim ? 'dim' : ''}">${s[i]}</span>`;
    if (i === 1 || i === 3) html += `<span class="${first === -1 || i + 1 <= first ? 'dim' : ''}">:</span>`;
  }
  $('#tDisplay').innerHTML = html;
  $('#tStart').disabled = bufSecs() === 0;
  $('#scrub').style.backgroundPosition = '0 50%';
}
$('#tStart').innerHTML = ICON.play + 'Start';
$('#tPlus').innerHTML = ICON.plus + '+10s';
$('#tCancel').innerHTML = ICON.close + 'Cancel';

// scrubber
const scrub = $('#scrub');
let sx = null, sbase = 0;
scrub.addEventListener('pointerdown', e => { sx = e.clientX; sbase = bufSecs(); scrub.setPointerCapture(e.pointerId); });
scrub.addEventListener('pointermove', e => {
  if (sx === null) return;
  const steps = Math.round((sx - e.clientX) / 6);
  tBuf = secsToBuf(clamp(sbase + steps, 0, 359999));
  store.set('tbuf', tBuf);
  renderSetup();
  scrub.style.backgroundPosition = `${-steps * 6}px 50%`;
});
['pointerup', 'pointercancel'].forEach(ev => scrub.addEventListener(ev, () => { sx = null; scrub.style.backgroundPosition = '0 50%'; }));

// wavy ring path
(function buildRing() {
  let d = '';
  const N = 360;
  for (let i = 0; i <= N; i++) {
    const t = i / N * Math.PI * 2, a = t - Math.PI / 2;
    const r = 100 + 7 * Math.cos(12 * t);
    d += (i ? 'L' : 'M') + (r * Math.cos(a)).toFixed(2) + ' ' + (r * Math.sin(a)).toFixed(2);
  }
  $('#ringTrack').setAttribute('d', d + 'Z');
  $('#ringProg').setAttribute('d', d + 'Z');
})();

let tTick = null;
const tLeftMs = () => timer.state === 'running' ? Math.max(0, timer.endAt - Date.now()) : timer.left;
function fmtLeft(ms) {
  const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
  return h ? `${h}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`;
}
function showTimerMode() {
  const run = timer.state !== 'idle';
  $('#timerSetup').hidden = run;
  $('#timerRun').hidden = !run;
  $('#tPause').innerHTML = timer.state === 'paused' ? ICON.play + 'Resume' : ICON.pause + 'Pause';
  applyTheme();
}
function updateRun() {
  const left = tLeftMs();
  $('#tLeft').textContent = fmtLeft(left);
  const pct = timer.total ? clamp(left / timer.total, 0, 1) * 100 : 0;
  $('#ringProg').style.strokeDasharray = `${pct} 100`;
  if (timer.state === 'running' && left <= 0) finishTimer();
}
function runLoop() {
  clearInterval(tTick);
  if (timer.state === 'running') tTick = setInterval(updateRun, 100);
}
function startTimer(secs) {
  unlockAudio();
  timer.state = 'running'; timer.total = secs * 1000; timer.endAt = Date.now() + timer.total; timer.left = timer.total;
  saveTimer(); showTimerMode(); updateRun(); runLoop();
}
function finishTimer() {
  clearInterval(tTick);
  timer.state = 'idle'; saveTimer(); showTimerMode();
  startRing({ title: "Time's up", sub: 'Timer finished', snooze: false }); ringKind = 'timer';
}
$('#tStart').addEventListener('click', () => { const s = bufSecs(); if (s) startTimer(s); });
$('#tPause').addEventListener('click', () => {
  if (timer.state === 'running') { timer.left = Math.max(0, timer.endAt - Date.now()); timer.state = 'paused'; }
  else if (timer.state === 'paused') { timer.endAt = Date.now() + timer.left; timer.state = 'running'; }
  saveTimer(); showTimerMode(); updateRun(); runLoop();
});
$('#tPlus').addEventListener('click', () => {
  timer.total += 10000;
  if (timer.state === 'running') timer.endAt += 10000; else timer.left += 10000;
  saveTimer(); updateRun();
});
$('#tCancel').addEventListener('click', () => {
  clearInterval(tTick); timer.state = 'idle'; saveTimer(); showTimerMode();
});
document.addEventListener('keydown', e => {
  if (tab !== 'timers' || timer.state !== 'idle' || e.target.matches('input,textarea')) return;
  if (/^[0-9]$/.test(e.key)) keyIn(e.key);
  else if (e.key === 'Backspace') keyIn('bk');
  else if (e.key === 'Enter' && bufSecs()) startTimer(bufSecs());
});

/* ============================================================
   Stopwatch
   ============================================================ */
const sw = Object.assign({ running: false, start: 0, base: 0, laps: [] }, store.get('sw', {}));
const saveSw = () => store.set('sw', sw);
const swMs = () => sw.base + (sw.running ? Date.now() - sw.start : 0);
let swRaf = null;
function renderSw() {
  const ms = swMs();
  const min = Math.floor(ms / 60000), sec = Math.floor(ms / 1000) % 60, cs = Math.floor(ms / 10) % 100;
  $('#swDigits').innerHTML =
    `<div class="sw-line"><span class="pre">${ICON.watch}</span><span>${pad(min)}</span></div>
     <div class="sw-line"><span class="pre">:</span><span>${pad(sec)}</span></div>
     <div class="sw-line"><span class="pre">:</span><span>${pad(cs)}</span></div>`;
}
function renderSwControls() {
  $('#swGo').innerHTML = sw.running ? ICON.pause + 'Stop' : ICON.play + (sw.base ? 'Resume' : 'Start');
  $('#swLap').disabled = !sw.running;
  $('#swReset').disabled = !sw.running && !sw.base;
  const f = ms => { const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60, c = Math.floor(ms / 10) % 100; return `${pad(m)}:${pad(s)}.${pad(c)}`; };
  $('#laps').innerHTML = [...sw.laps].reverse().map((l, i) =>
    `<div class="lap"><span>Lap ${sw.laps.length - i}</span><span>${f(l.split)}</span><span>${f(l.total)}</span></div>`).join('');
}
function swLoop() {
  cancelAnimationFrame(swRaf);
  const step = () => { renderSw(); if (sw.running && tab === 'stopwatch') swRaf = requestAnimationFrame(step); };
  step();
}
$('#swGo').addEventListener('click', () => {
  if (sw.running) { sw.base = swMs(); sw.running = false; }
  else { sw.start = Date.now(); sw.running = true; }
  saveSw(); renderSwControls(); swLoop();
});
$('#swLap').addEventListener('click', () => {
  const total = swMs(), last = sw.laps.length ? sw.laps[sw.laps.length - 1].total : 0;
  sw.laps.push({ total, split: total - last });
  saveSw(); renderSwControls();
});
$('#swReset').addEventListener('click', () => {
  sw.running = false; sw.base = 0; sw.laps = [];
  saveSw(); renderSwControls(); renderSw();
});
document.addEventListener('keydown', e => {
  if (tab === 'stopwatch' && e.code === 'Space' && !e.target.matches('button,input')) { e.preventDefault(); $('#swGo').click(); }
});

/* ============================================================
   Clock — customizable, with full-screen mode
   ============================================================ */
const FONTS = [
  { id: 'flex',  name: 'Modern',    css: "'Roboto Flex',sans-serif",       fw: 300 },
  { id: 'cond',  name: 'Condensed', css: "'Barlow Condensed',sans-serif",  fw: 500 },
  { id: 'mono',  name: 'Mono',      css: "'Roboto Mono',monospace",        fw: 500 },
  { id: 'orb',   name: 'Digital',   css: "'Orbitron',sans-serif",          fw: 500 },
  { id: 'serif', name: 'Serif',     css: "'Playfair Display',serif",       fw: 500 }
];
const THEMES = [
  { id: 'midnight', name: 'Midnight', bg: '#0b0b10', fg: '#f2f2f7', ac: '#9af27c' },
  { id: 'matrix',   name: 'Matrix',   bg: '#000000', fg: '#3dff6a', ac: '#b6ffc8' },
  { id: 'amber',    name: 'Amber',    bg: '#120a00', fg: '#ffb000', ac: '#ff6a00' },
  { id: 'paper',    name: 'Paper',    bg: '#f6f1e7', fg: '#1d1b17', ac: '#d1442e' },
  { id: 'lavender', name: 'Lavender', bg: '#1b0a28', fg: '#ecdcff', ac: '#f08cf5' },
  { id: 'ocean',    name: 'Ocean',    bg: '#06141f', fg: '#d6f1ff', ac: '#4cc3ff' },
  { id: 'sunset',   name: 'Sunset',   bg: '#1c0f1f', fg: '#ffe3d1', ac: '#ff7a59' },
  { id: 'mono',     name: 'Ink',      bg: '#ffffff', fg: '#111111', ac: '#111111' }
];
const CS_DEFAULT = {
  mode: 'digital', hour24: false, seconds: true, ampm: true, blink: true, date: true, nextAlarm: true,
  numerals: true, ticks: true, smooth: true, font: 'flex', size: 90,
  theme: 'midnight', bg: '#0b0b10', fg: '#f2f2f7', ac: '#9af27c', gradient: false,
  tz: 'local', wake: true, shift: true
};
let cs = Object.assign({}, CS_DEFAULT, store.get('clockset', {}));
if (!FONTS.some(f => f.id === cs.font)) cs.font = 'flex';
const saveCs = () => store.set('clockset', cs);
const csTz = () => cs.tz === 'local' ? LOCAL_TZ : cs.tz;

const stage = $('#clockStage'), csInner = $('#csInner'), csProbe = $('#csProbe');
const isImm = () => app.classList.contains('immersive');
let csEls = {}, csZ = null, csSec = -1, csMin = -1, csRunning = false;

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

function timeHTML(z) {
  const h = cs.hour24 ? pad(z.hour) : String(z.hour % 12 || 12);
  return `<span class="t">${h}</span><span class="col${cs.blink ? ' blink' : ''}">:</span><span class="t">${pad(z.minute)}</span>`
    + (cs.seconds ? `<span class="sec">:${pad(z.second)}</span>` : '')
    + (!cs.hour24 && cs.ampm ? `<span class="ap">${z.hour < 12 ? 'AM' : 'PM'}</span>` : '');
}
function analogSVG() {
  let s = '<svg viewBox="-100 -100 200 200" aria-hidden="true"><circle class="a-face" r="97"/>';
  if (cs.ticks) for (let i = 0; i < 60; i++) {
    const big = i % 5 === 0, a = i * Math.PI / 30, r1 = big ? 83 : 89, r2 = 94;
    s += `<line class="a-tick${big ? ' big' : ''}" x1="${(Math.sin(a) * r1).toFixed(2)}" y1="${(-Math.cos(a) * r1).toFixed(2)}" x2="${(Math.sin(a) * r2).toFixed(2)}" y2="${(-Math.cos(a) * r2).toFixed(2)}"/>`;
  }
  if (cs.numerals) for (let i = 1; i <= 12; i++) {
    const a = i * Math.PI / 6, r = cs.ticks ? 68 : 78;
    s += `<text class="a-num" x="${(Math.sin(a) * r).toFixed(2)}" y="${(-Math.cos(a) * r).toFixed(2)}" text-anchor="middle" dominant-baseline="central">${i}</text>`;
  }
  s += '<g id="hHand"><line class="a-hand h" x1="0" y1="8" x2="0" y2="-46"/></g><g id="mHand"><line class="a-hand m" x1="0" y1="10" x2="0" y2="-68"/></g>';
  if (cs.seconds) s += '<g id="sHand"><line class="a-sec" x1="0" y1="16" x2="0" y2="-80"/></g>';
  return s + '<circle class="a-pin" r="5"/></svg>';
}
function buildStage() {
  csInner.dataset.m = cs.mode;
  csInner.innerHTML = `<div class="cs-analog">${analogSVG()}</div><div class="cs-text"><div class="cs-time"></div><div class="cs-date"></div><div class="cs-next"></div></div>`;
  csEls = { h: $('#hHand', csInner), m: $('#mHand', csInner), s: $('#sHand', csInner),
            time: $('.cs-time', csInner), date: $('.cs-date', csInner), next: $('.cs-next', csInner) };
  csSec = -1;
}
function layoutStage() {
  const W = stage.clientWidth, H = stage.clientHeight;
  if (!W || !H) return;
  const dig = cs.mode !== 'analog';
  const row = cs.mode === 'both' && W / H > 1.2;
  csInner.classList.toggle('lay-row', row);
  csInner.classList.toggle('lay-col', cs.mode === 'both' && !row);
  const meta = cs.date || cs.nextAlarm;
  let tw = W * .9, th = H * .8, asz = 0;
  if (cs.mode === 'analog') asz = Math.min(W * .9, H * (meta ? .74 : .9));
  else if (cs.mode === 'both') {
    if (row) { asz = Math.min(W * .42, H * .84); tw = W * .46; th = H * .66; }
    else { asz = Math.min(W * .74, H * .46); tw = W * .9; th = H * .3; }
  }
  const scale = cs.size / 100;
  let fs = 0;
  if (dig) {
    csProbe.innerHTML = timeHTML({ hour: 10, minute: 0, second: 0 });
    csProbe.style.fontSize = '100px';
    const w = csProbe.getBoundingClientRect().width || 1;
    fs = Math.min(100 * tw / w, th * .7) * scale;
  }
  asz *= scale;
  const ms = dig ? clamp(fs * .2, 13, 44) : clamp(asz * .07, 13, 34);
  csInner.style.setProperty('--fs', fs + 'px');
  csInner.style.setProperty('--asz', asz + 'px');
  csInner.style.setProperty('--ms', ms + 'px');
}
function applyCs() {
  const v = $('#view-clock'), f = FONTS.find(x => x.id === cs.font) || FONTS[0];
  v.style.setProperty('--c-bg', cs.bg); v.style.setProperty('--c-fg', cs.fg); v.style.setProperty('--c-ac', cs.ac);
  v.style.setProperty('--c-font', f.css); v.style.setProperty('--c-fw', f.fw);
  stage.style.background = cs.gradient ? `linear-gradient(145deg, ${cs.bg}, color-mix(in srgb, ${cs.bg} 60%, ${cs.ac}))` : cs.bg;
  buildStage(); layoutStage();
  if (isImm()) applyTheme();
}
function change(patch, rebuildUI = true) {
  Object.assign(cs, patch); saveCs(); applyCs();
  if (rebuildUI) renderSettings();
}

function dateText(now) {
  let t = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric', timeZone: csTz() }).format(now);
  if (cs.tz !== 'local') { const c = CITIES.find(x => x.tz === cs.tz); if (c) t += ' · ' + c.n; }
  return t;
}
function nextAlarmText() {
  let best = null;
  alarms.forEach(a => { if (!a.on) return; const d = nextOccurrence(a); if (d && (!best || d < best)) best = d; });
  if (!best) return '';
  const t = to12(best.getHours());
  return `Next alarm · ${best.toLocaleDateString(undefined, { weekday: 'short' })} ${t.h}:${pad(best.getMinutes())} ${t.ap}`;
}
function applyShift() {
  if (cs.shift && isImm()) {
    const x = (csMin * 37) % 41 - 20, y = (csMin * 53) % 31 - 15;
    csInner.style.transform = `translate(${x}px, ${y}px)`;
  } else csInner.style.transform = '';
}
function csTick() {
  if (tab !== 'clock') { csRunning = false; return; }
  const now = new Date(), sec = Math.floor(now.getTime() / 1000);
  if (sec !== csSec) {
    csSec = sec; csZ = zoned(csTz(), now);
    if (cs.mode !== 'analog') csEls.time.innerHTML = timeHTML(csZ);
    csEls.date.textContent = cs.date ? dateText(now) : '';
    csEls.next.textContent = cs.nextAlarm ? nextAlarmText() : '';
    if (csZ.minute !== csMin) { csMin = csZ.minute; applyShift(); }
  }
  if (cs.mode !== 'digital' && csZ) {
    const s = csZ.second + (cs.smooth ? now.getMilliseconds() / 1000 : 0);
    const m = csZ.minute + s / 60, h = (csZ.hour % 12) + m / 60;
    csEls.h.setAttribute('transform', `rotate(${h * 30})`);
    csEls.m.setAttribute('transform', `rotate(${m * 6})`);
    if (csEls.s) csEls.s.setAttribute('transform', `rotate(${s * 6})`);
  }
  if (cs.mode !== 'digital' && cs.smooth && cs.seconds) requestAnimationFrame(csTick);
  else setTimeout(csTick, 150);
}
function startCs() { if (csRunning) return; csRunning = true; csTick(); }

/* ---- settings panel ---- */
function renderSettings() {
  const box = $('#clockSettings'), keep = box.scrollTop;
  box.innerHTML = '';
  box.appendChild(el('h2', 'set-title', 'Customize'));
  const group = label => { const g = el('div', 'set-group'); if (label) g.appendChild(el('div', 'set-label', label)); box.appendChild(g); return g; };
  const seg = (g, key, opts) => {
    const s = el('div', 'seg');
    opts.forEach(([v, l]) => { const b = el('button', cs[key] === v ? 'on' : '', l); b.addEventListener('click', () => change({ [key]: v })); s.appendChild(b); });
    g.appendChild(s);
  };
  const toggle = (g, key, label) => {
    const r = el('button', 'row-toggle', `<span>${label}</span><span class="tgl"></span>`);
    r.setAttribute('role', 'switch'); r.setAttribute('aria-checked', !!cs[key]);
    r.addEventListener('click', () => change({ [key]: !cs[key] }));
    g.appendChild(r);
  };
  const digital = cs.mode !== 'analog', analog = cs.mode !== 'digital';

  seg(group('Style'), 'mode', [['digital', 'Digital'], ['analog', 'Analog'], ['both', 'Both']]);

  let g = group('Theme');
  const sw = el('div', 'swatches');
  THEMES.forEach(t => {
    const b = el('button', 'swatch' + (cs.theme === t.id ? ' on' : ''), `12<i style="background:${t.ac}"></i>`);
    b.style.background = t.bg; b.style.color = t.fg; b.title = t.name; b.setAttribute('aria-label', t.name);
    b.addEventListener('click', () => change({ theme: t.id, bg: t.bg, fg: t.fg, ac: t.ac }));
    sw.appendChild(b);
  });
  g.appendChild(sw);

  g = group('Colors');
  const row = el('div', 'colors');
  [['bg', 'Background'], ['fg', 'Text'], ['ac', 'Accent']].forEach(([k, l]) => {
    const lab = el('label', 'colorpick', `<input type="color" value="${cs[k]}"><span>${l}</span>`);
    const inp = $('input', lab);
    inp.addEventListener('input', () => { cs[k] = inp.value; cs.theme = 'custom'; saveCs(); applyCs(); });
    inp.addEventListener('change', renderSettings);
    row.appendChild(lab);
  });
  g.appendChild(row);
  toggle(g, 'gradient', 'Gradient background');

  g = group('Font');
  const fg = el('div', 'fontgrid');
  FONTS.forEach(f => {
    const b = el('button', cs.font === f.id ? 'on' : '', `<span style="font-family:${f.css};font-weight:${f.fw}">12:45</span><small>${f.name}</small>`);
    b.addEventListener('click', () => change({ font: f.id }));
    fg.appendChild(b);
  });
  g.appendChild(fg);

  g = group();
  g.appendChild(el('div', 'set-label', `<span>Size</span><b id="sizeVal">${cs.size}%</b>`));
  const r = el('input'); r.type = 'range'; r.min = 30; r.max = 100; r.value = cs.size; r.setAttribute('aria-label', 'Clock size');
  r.addEventListener('input', () => { cs.size = +r.value; saveCs(); applyCs(); $('#sizeVal').textContent = cs.size + '%'; });
  g.appendChild(r);

  seg(group('Time format'), 'hour24', [[false, '12-hour'], [true, '24-hour']]);

  g = group('Time zone');
  const sel = el('select', '', `<option value="local">Local (${LOCAL_TZ.replace(/_/g, ' ')})</option>` +
    CITIES.map(c => `<option value="${c.tz}">${c.n}, ${c.c}</option>`).join(''));
  sel.value = cs.tz; sel.setAttribute('aria-label', 'Time zone');
  sel.addEventListener('change', () => change({ tz: sel.value }));
  g.appendChild(sel);

  g = group('Show');
  toggle(g, 'seconds', 'Seconds');
  if (digital && !cs.hour24) toggle(g, 'ampm', 'AM / PM');
  if (digital) toggle(g, 'blink', 'Blinking colon');
  toggle(g, 'date', 'Date');
  toggle(g, 'nextAlarm', 'Next alarm');

  if (analog) {
    g = group('Analog face');
    toggle(g, 'numerals', 'Numerals');
    toggle(g, 'ticks', 'Tick marks');
    toggle(g, 'smooth', 'Smooth seconds hand');
  }

  g = group('Display');
  toggle(g, 'wake', 'Keep screen awake');
  toggle(g, 'shift', 'Burn-in protection (slow drift)');

  g = group();
  const acts = el('div', 'set-actions');
  const fb = el('button', 'btn-fill', 'Full screen'); fb.addEventListener('click', enterImmersive);
  const rb = el('button', 'btn-out', 'Reset'); rb.addEventListener('click', () => { cs = Object.assign({}, CS_DEFAULT); saveCs(); applyCs(); renderSettings(); });
  acts.append(fb, rb); g.appendChild(acts);
  box.scrollTop = keep;
}

/* ---- full screen ---- */
let wakeLock = null, idleT = null;
async function requestWake() {
  if (!cs.wake || !('wakeLock' in navigator)) return;
  try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } catch {}
}
function releaseWake() { try { wakeLock && wakeLock.release(); } catch {} wakeLock = null; }
function pokeIdle() {
  app.classList.remove('idle');
  clearTimeout(idleT);
  if (isImm()) idleT = setTimeout(() => { if (!app.classList.contains('settings-open')) app.classList.add('idle'); }, 3000);
}
async function enterImmersive() {
  if (tab !== 'clock') setTab('clock');
  app.classList.add('immersive');
  applyTheme(); applyShift(); pokeIdle(); requestWake(); startCs();
  const root = document.documentElement;
  if (root.requestFullscreen && !document.fullscreenElement) { try { await root.requestFullscreen({ navigationUI: 'hide' }); } catch {} }
}
function exitImmersive() {
  app.classList.remove('immersive', 'settings-open', 'idle');
  clearTimeout(idleT); releaseWake(); applyShift(); applyTheme();
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
$('#csFull').addEventListener('click', enterImmersive);
$('#csExit').addEventListener('click', exitImmersive);
$('#csGear').addEventListener('click', () => { app.classList.toggle('settings-open'); pokeIdle(); });
stage.addEventListener('dblclick', () => isImm() ? exitImmersive() : enterImmersive());
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isImm()) exitImmersive(); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && isImm()) { if (app.classList.contains('settings-open')) app.classList.remove('settings-open'); else exitImmersive(); return; }
  if (tab !== 'clock' || e.target.matches('input,select,textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'f' || e.key === 'F') { e.preventDefault(); isImm() ? exitImmersive() : enterImmersive(); }
});
['mousemove', 'pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, () => { if (isImm()) pokeIdle(); }, { passive: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden && isImm()) requestWake(); });
new ResizeObserver(layoutStage).observe(stage);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(layoutStage);

/* ============================================================
   Boot
   ============================================================ */
renderSettings();
applyCs();
renderAlarms();
renderSetup();
renderSw();
renderSwControls();
setTab(tab);
if (timer.state !== 'idle') {
  if (timer.state === 'running' && timer.endAt <= Date.now()) { timer.state = 'idle'; saveTimer(); }
  else { showTimerMode(); updateRun(); runLoop(); }
}
showTimerMode();
setInterval(() => {
  checkAlarms();
  if (tab === 'world') renderWorld(false);
}, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderWorld(true); if (tab === 'stopwatch') swLoop(); } });
})();
