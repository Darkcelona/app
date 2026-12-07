import { MONTHS_FULL } from './config.js';
import { t, tp, mesesCortos } from './i18n.js';

// ── Escapado / URLs seguras ─────────────────────────────

/** Escapa texto para HTML, tanto en contenido como dentro de atributos. */
export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Devuelve la URL solo si es http(s); si no, cadena vacía (bloquea javascript:, data:, etc.). */
export function safeUrl(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') ? u.href : '';
  } catch {
    return '';
  }
}

// ── Fechas ──────────────────────────────────────────────

export function toISODate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function today() {
  return toISODate(new Date());
}

export function parseDate(str) {
  if (!str || typeof str !== 'string') return null;
  const m = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d);
  // Rechaza fechas imposibles (31 de febrero, etc.)
  return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
}

export function formatDate(str) {
  const d = parseDate(str);
  return d ? `${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}` : '';
}

export function addDays(dateStr, n) {
  const d = parseDate(dateStr);
  if (!d) return '';
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

// ── Asistentes y nombres ────────────────────────────────

export function getAttendees(str) {
  if (!str) return [];
  return String(str).split(/[\n,]/).map(s => s.trim()).filter(Boolean);
}

/** Normaliza un nombre para compararlo: sin acentos, sin signos ("Omar?" → "omar"). */
export function normalizeName(s) {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase();
}

// ── Identificadores ─────────────────────────────────────

export function uid() {
  return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Hash corto y estable (djb2) para ids que no cambian entre sincronizaciones. */
export function hashId(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return 'x' + (h >>> 0).toString(36);
}

// ── YouTube ─────────────────────────────────────────────

export function extractYtId(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split('?')[0];
    const v = u.searchParams.get('v');
    if (v) return v;
    const m = u.pathname.match(/(?:embed|shorts|v)\/([^/?&]+)/);
    if (m) return m[1];
  } catch { /* cae al regex */ }
  const m = String(url).match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([^?&/]{11})/);
  return m ? m[1] : '';
}

export function ytThumb(id) {
  return /^[\w-]{6,20}$/.test(id) ? `https://img.youtube.com/vi/${id}/mqdefault.jpg` : '';
}

export function formatRelativeTime(isoStr) {
  const t = new Date(isoStr).getTime();
  if (Number.isNaN(t)) return '';
  const mins = Math.floor((Date.now() - t) / 60000);
  if (mins < 1) return t('hace un momento');
  if (mins < 60) return t('hace {n} min', { n: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('hace {n} h', { n: hrs });
  const days = Math.floor(hrs / 24);
  return tp(days, 'hace {n} día', 'hace {n} días');
}

// ── Fechas escritas a mano en el Excel ──────────────────

function isoOf(y, m, d) {
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return parseDate(iso) ? iso : '';
}

/**
 * Texto → { fecha, fechaFin } ('' si no es fecha). Mismo criterio que apps-script/Code.gs:
 * 12/05/2026 · 2026-05-12 · 02-04/10/2026 · 29-30-31/10/2026 · 30/04-02/05/2027
 */
export function parseDateText(raw) {
  const none = { fecha: '', fechaFin: '' };
  const s = String(raw ?? '').trim();
  let r;
  if ((r = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return { fecha: isoOf(+r[1], +r[2], +r[3]), fechaFin: '' };
  if ((r = s.match(/^(\d{1,2})[/.](\d{1,2})-(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/))) {
    const a = isoOf(+r[5], +r[2], +r[1]);
    return a ? { fecha: a, fechaFin: isoOf(+r[5], +r[4], +r[3]) } : none;
  }
  if ((r = s.match(/^(\d{1,2})((?:-\d{1,2})*)[/.](\d{1,2})[/.](\d{4})$/))) {
    const first = isoOf(+r[4], +r[3], +r[1]);
    if (!first) return none;
    const days = r[2] ? r[2].split('-').filter(Boolean) : [];
    const end = days.length ? isoOf(+r[4], +r[3], +days[days.length - 1]) : '';
    return { fecha: first, fechaFin: end > first ? end : '' };
  }
  if ((r = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2})$/))) return { fecha: isoOf(2000 + +r[3], +r[2], +r[1]), fechaFin: '' };
  return none;
}

/** Fecha (con rango opcional) → texto con el mismo formato que usa el Excel. */
export function formatDateRangeText(fecha, fechaFin) {
  if (!fechaFin || fechaFin <= fecha) return fecha;
  const [ay, am, ad] = fecha.split('-'), [by, bm, bd] = fechaFin.split('-');
  if (ay !== by) return fecha;
  return am === bm ? `${ad}-${bd}/${am}/${ay}` : `${ad}/${am}-${bd}/${bm}/${ay}`;
}

/** Texto legible de un rango: "2–4 oct", "30 abr – 2 may". */
export function formatShortRange(fecha, fechaFin) {
  const a = parseDate(fecha), b = parseDate(fechaFin);
  if (!a || !b) return '';
  const M = mesesCortos();
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${M[a.getMonth()]}`
    : `${a.getDate()} ${M[a.getMonth()]} – ${b.getDate()} ${M[b.getMonth()]}`;
}

// ── Asistentes (mismo criterio que apps-script/Code.gs) ──

/** Nombres con los que una persona aparece en el Excel, normalizados. */
export function namesOf(user) {
  if (!user) return [];
  return [user.nombre, ...(user.aliases || [])].map(normalizeName).filter(Boolean);
}

/** ¿Aparece alguno de esos nombres en el texto de asistentes? ("Omar?" y "Omar + 1" cuentan) */
export function attends(text, names) {
  if (!names.length) return false;
  return getAttendees(text).some(a => names.includes(normalizeName(a)));
}

export function addAttendee(text, user) {
  const names = namesOf(user);
  const present = String(text || '').split('\n').some(l => names.includes(normalizeName(l)));
  return present ? text : (text ? text + '\n' : '') + user.nombre;
}

export function removeAttendee(text, user) {
  const names = namesOf(user);
  const out = [];
  for (let line of String(text || '').split('\n')) {
    if (names.includes(normalizeName(line))) continue;
    if (line.includes(',')) line = line.split(',').filter(p => !names.includes(normalizeName(p))).join(',');
    out.push(line);
  }
  return out.join('\n').trim();
}

// ── Claves de eventos ──

/** Clave de una fila en el Excel: la misma que usa Code.gs para localizarla. */
export const eventKey = ev => `${ev.fecha}|${String(ev.evento || '').trim().toLowerCase()}`;

/** Asigna ids estables (hash de fecha+evento) para que no cambien entre sincronizaciones. */
// Nombres de tipo antiguos que se muestran con el nombre actual (el Excel real, al importarlo, aún trae el viejo).
const TIPOS_ANTIGUOS = { 'Concierto Tributo': 'Tributo', 'Barbacoa': 'Eventos Darkcelona' };

export function assignIds(list) {
  const seen = new Set();
  return list.map(ev => {
    const base = hashId(eventKey(ev));
    let id = base, n = 2;
    while (seen.has(id)) id = `${base}-${n++}`;
    seen.add(id);
    return { ...ev, id, tipo: TIPOS_ANTIGUOS[ev.tipo] || ev.tipo };
  });
}

// ── Acceso ──────────────────────────────────────────────

/** Saca el código de lo que la persona pegue: el enlace completo (…#acceso=CÓDIGO) o solo el código. */
export function extraerCodigo(texto) {
  const t = String(texto ?? '').trim();
  const m = t.match(/[#?&]acceso=([^&\s#]+)/);
  const crudo = m ? m[1] : t.replace(/\s+/g, '');
  try { return decodeURIComponent(crudo); } catch { return crudo; }
}

/** ¿El texto es solo una dirección web? */
export const esEnlace = texto => /^https?:\/\/[^\s<>"']+$/i.test(String(texto ?? '').trim());

/** Enlace de Google Maps para un sitio. Solo cuenta la primera línea (las siguientes suelen ser horas o notas). */
export function mapsUrl(sitio) {
  const lugar = String(sitio ?? '').split('\n')[0].trim();
  if (esEnlace(lugar)) return lugar;   // ya es un enlace (share.google, maps.app…): se abre tal cual
  return lugar ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lugar)}` : '';
}

/** Enlace de entradas escrito dentro del texto del evento ("Entradas: https://…"). Solo si lo precede la palabra "entradas". */
export function entradasDeTexto(texto) {
  const m = String(texto ?? '').match(/entradas?[^\S\n]*:?[^\S\n]*(https?:\/\/[^\s<>"']+)/i);
  return m ? safeUrl(m[1].replace(/[.,;)]+$/, '')) : '';
}

// ── Calendario (Google / .ics) ──────────────────────────
// Los planes no tienen hora, así que van como evento de día completo (o de varios días si hay fecha fin).
const ymd = s => String(s).replace(/-/g, '');

/** Texto de la descripción: previa, entradas y propone. */
function detallesCalendario(ev, appUrl) {
  const l = [];
  if (ev.previa) l.push('🍺 ' + t('Previa') + ': ' + ev.previa);
  const tk = safeUrl(ev.tickets) || entradasDeTexto(ev.evento);
  if (tk) l.push('🎟️ ' + t('Entradas') + ': ' + tk);
  if (ev.propone) l.push(t('Propone') + ': ' + ev.propone);
  if (appUrl) l.push('Darkcelona Agenda: ' + appUrl);
  return l.join('\n');
}

/** Rango [inicio, fin exclusivo] en AAAAMMDD, como lo piden Google e iCalendar para los días completos. */
function rangoCalendario(ev) {
  const fin = ev.fechaFin && ev.fechaFin > ev.fecha ? ev.fechaFin : ev.fecha;
  return [ymd(ev.fecha), ymd(addDays(fin, 1))];
}

/** Enlace que abre Google Calendar con el plan ya relleno (la persona solo pulsa Guardar). */
export function calendarioGoogleUrl(ev, appUrl = '') {
  const [a, b] = rangoCalendario(ev);
  const p = new URLSearchParams({
    action: 'TEMPLATE',
    text: String(ev.evento || '').split('\n')[0].trim(),
    dates: `${a}/${b}`,
    details: detallesCalendario(ev, appUrl),
    location: String(ev.sitio || '').split('\n')[0].trim(),
  });
  return 'https://calendar.google.com/calendar/render?' + p.toString();
}

const icsTexto = s => String(s ?? '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
/** Corta las líneas a 75 caracteres, como exige el formato. */
const icsLinea = l => (l.match(/.{1,73}/gu) || ['']).map((t, i) => (i ? ' ' : '') + t).join('\r\n');

/** Contenido de un archivo .ics (Apple Calendario, Outlook, Google...). */
export function calendarioIcs(ev, appUrl = '', ahora = new Date()) {
  const [a, b] = rangoCalendario(ev);
  const sello = ahora.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lineas = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Darkcelona Agenda//ES', 'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${hashId(eventKey(ev))}-${a}@darkcelona`,
    `DTSTAMP:${sello}`,
    `DTSTART;VALUE=DATE:${a}`,
    `DTEND;VALUE=DATE:${b}`,
    `SUMMARY:${icsTexto(String(ev.evento || '').split('\n')[0].trim())}`,
  ];
  const loc = String(ev.sitio || '').split('\n')[0].trim();
  if (loc) lineas.push(`LOCATION:${icsTexto(loc)}`);
  const det = detallesCalendario(ev, appUrl);
  if (det) lineas.push(`DESCRIPTION:${icsTexto(det)}`);
  lineas.push('END:VEVENT', 'END:VCALENDAR');
  return lineas.map(icsLinea).join('\r\n') + '\r\n';
}

// ── Personas, acompañantes ("+N") y aforo ────────────────
const NO_PERSONA = /(ap[uú]ntate|formulario|cerrad|pendiente|sold ?out|aforo|reserva|m[aá]ximo|lista|plazas|completa)/i;

/** Cuántas personas hay: una por línea que parezca un nombre (se saltan encabezados, "LISTA CERRADA"...), más los "+N" de cada línea. */
export function personasEn(text) {
  let n = 0;
  for (const raw of String(text || '').split('\n')) {
    const l = raw.trim().replace(/^\d+\s*[.)\-]\s*/, '').trim();
    if (!l || l.length > 45 || l.endsWith(':') || NO_PERSONA.test(l) || !/[a-zA-Z\u00c0-\u024f]/.test(l)) continue;
    n += 1;
    for (const m of l.matchAll(/\+\s*(\d{1,2})\b/g)) n += Number(m[1]);
  }
  return n;
}

/** Plazo para apuntarse vencido: a partir del día siguiente a la fecha límite (ese día aún se puede). */
export const plazoVencido = (ev, hoy = today()) => !!ev.fechaLimite && hoy > ev.fechaLimite;
/** ¿Hay sitio para `extra` personas más? (false si está marcado como completo, se pasaría del límite o se acabó el plazo). */
export const hayEspera = ev => !!(ev.espera && String(ev.espera).trim());
export const hayHueco = (ev, extra = 1) => !plazoVencido(ev) && !ev.cerrado && !(ev.limite && personasEn(ev.asistentes) + extra > ev.limite) && !hayEspera(ev);   // con gente en la lista de espera el plan sigue cerrado: nadie entra solo, lo decide quien lo organiza
/** Completo: marcado a mano o ya sin hueco para una persona más (sin contar el plazo). */
export const estaCompleto = ev => !!ev.cerrado || !!(ev.limite && personasEn(ev.asistentes) + 1 > ev.limite);

function lineaDe(text, names) {
  const lines = String(text || '').split('\n');
  const i = lines.findIndex(l => !l.includes(',') && names.includes(normalizeName(l)));
  return { lines, i };
}

/** Acompañantes que llevo (el "+N" de mi línea), o null si no estoy apuntado en una línea propia. */
export function acompanantes(text, user) {
  const { lines, i } = lineaDe(text, namesOf(user));
  if (i < 0) return null;
  const m = lines[i].match(/\+\s*(\d{1,2})\b/);
  return m ? Number(m[1]) : 0;
}

/** El texto de asistentes con mi "+N" cambiado; null si no se puede. */
export function setAcompanantes(text, user, n) {
  const { lines, i } = lineaDe(text, namesOf(user));
  if (i < 0) return null;
  const base = lines[i].replace(/\s*\(?\+\s*\d+\)?\s*$/, '').trim();
  lines[i] = n > 0 ? `${base} + ${n}` : base;
  return lines.join('\n');
}

// ── Lista de espera ─────────────────────────────────────
// Un plan completo, cerrado o fuera de plazo deja apuntarse, pero a una lista de espera aparte (ev.espera, igual que ev.asistentes).

/** Me apunto: si hay hueco entro en asistentes; si no, entro en la lista de espera. */
export function aplicarUnirse(ev, user) {
  if (hayHueco(ev, 1)) return { asistentes: addAttendee(ev.asistentes, user), espera: removeAttendee(ev.espera, user) };
  return { asistentes: ev.asistentes, espera: addAttendee(ev.espera, user) };
}

/** Me quito, esté en la lista que esté. */
export function aplicarSalir(ev, user) {
  return { asistentes: removeAttendee(ev.asistentes, user), espera: removeAttendee(ev.espera, user) };
}

/** Mi puesto en la lista de espera (1 = el primero), o 0 si no estoy. */
export function puestoEnEspera(espera, user) {
  const nombres = namesOf(user);
  const i = getAttendees(espera).findIndex(a => nombres.includes(normalizeName(a)));
  return i + 1;
}
