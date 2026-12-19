import { APP_VERSION, SYNC_MIN_INTERVAL_MS } from './config.js';
import { escHtml, safeUrl, parseDate, uid, today, extractYtId, ytThumb, addAttendee, removeAttendee, extraerCodigo, hayHueco, plazoVencido, acompanantes, setAcompanantes, aplicarUnirse, aplicarSalir, puestoEnEspera } from './utils.js';
import {
  getEvents, setEvents, getUser, isAdmin, isComite, hasMe, getCode, setCode, getApiUrl, setDevApiUrl, EN_LOCAL, clearSession, lsGet, lsSet,
} from './store.js';
import { filters, renderEvents, renderBares, renderHistorial, toggleAttendees, fillTypeSelect, renderNovedades, renderNovedadesAviso } from './render.js';
import { asegurarVisto, entrarNovedades, salirNovedades } from './novedades.js';
import { initPersonas, refrescarPersonas } from './personas.js';
import { abrirCalendario, elegirCalendario, cerrarCalendario, resetearCalendario } from './calendario.js';
import { renderProfile, profileState } from './profile.js';
import { renderCumples, renderCumpleBanner, ocultarAvisoHoy } from './cumples.js';
import { renderGrupos } from './grupos.js';
import { initListas, abrirLista, cerrarLista, guardarLista, borrarLista } from './listas.js';
import { loadAdmin, adminAction, adminCreate, setLogFilter } from './admin.js';
import { initComite, loadComite, refrescarComite, resetComite, comiteAction, cerrarFormulario as cerrarComite } from './comite.js';
import { initPropuestas, abrirPropuestas, cerrarPropuestas, enviarPropuesta } from './propuestas.js';
import {
  AuthError, isConfigured, isLoggedIn, syncNow, loadHistoryPage, loadMyHistory, pendingCount,
  queueUpsert, queueDelete, queueJoin, queueLeave, queuePlus, queueFlag, diffEvent, subirImagen, comiteCall,
} from './api.js';
import { $, showToast } from './ui.js';
import { celebrar, mascotaHTML } from './mascota.js';
import { reducirConMiniatura } from './imagen.js';
import { getAttendees } from './utils.js';
import { t, tp, traducirDom, iniciarSelectores } from './i18n.js';

console.info(`Darkcelona ${APP_VERSION}`);

// ── Acceso ──────────────────────────────────────────────
function showAccess(msg) {
  $('access-msg').textContent = msg;
  $('access-mascota').innerHTML = mascotaHTML('saludo', { clase: 'mascota-acceso', una: true });
  $('access-screen').hidden = false;
  document.body.classList.add('locked');
  $('user-chip').hidden = true;
  $('admin-chip').hidden = true;
  document.querySelector('.fab').hidden = true;
}

function hideAccess() {
  $('access-screen').hidden = true;
  document.body.classList.remove('locked');
}

/** El botón ＋ de crear plan solo se ve en Quedadas (y con sesión iniciada). */
function actualizarFab() {
  document.querySelector('.fab').hidden = !(getUser() && currentTab === 'quedadas');
}

/** Pinta lo que depende de quién soy: nombre en la cabecera, pestaña Admin y botón de añadir. */
function applyUserUI() {
  const user = getUser();
  $('user-chip').hidden = !user;
  if (user) $('user-chip').textContent = '👤 ' + user.nombre;
  $('admin-chip').hidden = !isAdmin();
  actualizarFab();
  avisoPropuestas();
}

/** Eventos Darkcelona: al comité, aviso bien visible mientras haya propuestas sin resolver; el resto propone desde su perfil. */
function avisoPropuestas() {
  const n = isComite() ? getUser().propuestas || 0 : 0;
  $('propuestas-banner').hidden = !n;
  if (n) $('propuestas-texto').textContent = tp(n, '🔔 Hay {n} propuesta de Evento Darkcelona', '🔔 Hay {n} propuestas de Evento Darkcelona');
  if (n) $('user-chip').insertAdjacentHTML('beforeend', `<span class="chip-badge">${n}</span>`);
}

/** El comité acepta una propuesta: se abre el plan nuevo ya relleno; se da por aceptada al guardarlo. */
let propuestaEnCurso = null;
function crearDesdePropuesta(p) {
  selectTab('quedadas');
  openModal();
  propuestaEnCurso = p.id;
  $('f-tipo').value = 'Eventos Darkcelona';
  $('f-evento').value = p.idea;
  $('f-sitio').value = p.sitio;
  $('f-propone').value = p.nombre;
  $('f-asistentes').value = '';
  $('f-fecha').value = '';
  showToast(p.cuando ? `Pon la fecha. Proponía: ${p.cuando}` : 'Pon la fecha y revisa los datos');
}

async function darPorAceptada(id) {
  try {
    await comiteCall('propuesta.resolver', { id, aceptada: true });
    runSync(false);
  } catch (err) {
    showToast('❌ El plan se ha creado, pero la propuesta sigue pendiente: ' + err.message, 'error');
  }
}

function logout(msg) {
  clearSession();
  profileState.pastLimit = 30;
  profileState.filtro = '';
  resetComite();
  renderAll();
  applyUserUI();
  selectTab('quedadas');
  showAccess(msg);
}

// ── Pestañas y filtros ──────────────────────────────────
let currentTab = 'quedadas';

function selectTab(name) {
  if (currentTab === 'novedades' && name !== 'novedades') salirNovedades();
  if (name === 'novedades' && currentTab !== 'novedades') entrarNovedades();
  currentTab = name;
  document.querySelectorAll('.nav-tab').forEach(t => {
    const active = t.dataset.tab === name;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'panel-' + name));
  actualizarFab();
  $('user-chip').classList.toggle('active', name === 'perfil' || name === 'comite');   // Perfil y Admin ya no están en la barra: se marcan arriba a la derecha
  $('admin-chip').classList.toggle('active', name === 'admin');
  if (name === 'quedadas') { filters.type = 'all'; filters.search = ''; $('search-input').value = ''; renderEvents(); }   // volver a Quedadas (pestaña o logo) siempre con el filtro en Todos
  if (name === 'novedades') { renderNovedades(); renderNovedadesAviso(); }
  if (name === 'bares') renderBares();
  if (name === 'cumples') renderCumples();
  if (name === 'grupos') renderGrupos();
  if (name === 'historial') { renderHistorial(); ensureHistory(); }
  if (name === 'perfil') { renderProfile(false); ensureMyHistory(); }
  if (name === 'admin') loadAdmin();
  if (name === 'comite') loadComite();
}

/** Historial: la primera página, guardada de la vez anterior, se ve al instante; luego se pide la actual. */
async function ensureHistory() {
  if (!isLoggedIn()) return;
  try { await loadHistoryPage(true); } catch (err) { if (err instanceof AuthError) return handleAuthLost(); }
  if (currentTab === 'historial') renderHistorial();
}

/** Perfil: el servidor devuelve solo los eventos pasados en los que aparezco, no todo el histórico. */
async function ensureMyHistory() {
  if (!isLoggedIn()) return;
  try { await loadMyHistory(); } catch (err) { if (err instanceof AuthError) return handleAuthLost(); }
  if (currentTab === 'perfil') renderProfile(true);
}

function selectFilter(chip) {
  filters.type = chip.dataset.filter;
  renderEvents();
}

function renderAll() {
  asegurarVisto();
  if (currentTab === 'novedades') renderNovedades();
  renderNovedadesAviso();
  renderEvents();
  renderCumpleBanner();
  if (currentTab === 'cumples') renderCumples();
  if (currentTab === 'grupos') renderGrupos();
  if (currentTab === 'bares') renderBares();
  if (currentTab === 'historial') renderHistorial();
  if (currentTab === 'perfil') renderProfile(true);
}

// ── Estado de la sincronización ─────────────────────────
function updateSyncBar(state, msg) {
  const bar = $('sync-bar'), icon = $('sync-icon'), text = $('sync-text');
  const pending = pendingCount();
  if (state === 'ok' && !pending) { bar.hidden = true; return; }
  bar.hidden = false;
  if (state === 'syncing') {
    bar.className = 'sync-bar syncing';
    icon.innerHTML = '<span class="spin">🔄</span>';
    text.className = 'sync-text syncing';
    text.textContent = getEvents().length ? t('Sincronizando…') : t('Conectando con el servidor… la primera vez puede tardar hasta un minuto');
  } else if (state === 'err') {
    bar.className = 'sync-bar err';
    icon.textContent = '⚠️';
    text.className = 'sync-text err';
    text.textContent = (msg || t('Sin conexión')) + (pending ? ' · ' + tp(pending, '{n} cambio por enviar', '{n} cambios por enviar') : '');
  } else {
    bar.className = 'sync-bar syncing';
    icon.textContent = '⏳';
    text.className = 'sync-text syncing';
    text.textContent = tp(pending, '{n} cambio por enviar…', '{n} cambios por enviar…');
  }
}

const REJECT_MSG = {
  forbidden: 'No tienes permiso para eso',
  not_found: 'Ese plan ya no existe (puede que se haya archivado o borrado)',
  full: '😕 Ese plan está completo: ya no caben más',
  deadline: '⏳ Ya se acabó el plazo para apuntarse a ese plan',
};

let lastSyncAt = 0;
let flushTimer;

function handleAuthLost() {
  logout(t('Tu acceso ya no es válido. Pide un enlace nuevo a un admin del grupo.'));
}

async function runSync(manual) {
  if (!isLoggedIn()) return;
  updateSyncBar('syncing');
  try {
    const res = await syncNow();
    lastSyncAt = Date.now();
    applyUserUI();
    renderAll();
    updateSyncBar('ok');
    res.rejected.forEach(r => showToast('❌ ' + (REJECT_MSG[r.error] ? t(REJECT_MSG[r.error]) : r.error), 'error'));
    if (manual) showToast(t('✓ Sincronizado'));
    if (currentTab === 'admin') loadAdmin();
  } catch (err) {
    if (err instanceof AuthError) return handleAuthLost();
    const offline = err instanceof TypeError || !navigator.onLine;
    updateSyncBar('err', offline ? t('Sin conexión: se enviará al volver la red') : err.message.slice(0, 80));
    if (manual) showToast(t('❌ No se pudo sincronizar'), 'error');
  }
}

/** Envía los cambios poco después de hacerlos (agrupa varios seguidos). */
function scheduleFlush() {
  updateSyncBar('pending');
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => runSync(false), 700);
}

// ── Apuntarse / quitarse ────────────────────────────────
function toggleGoing(id, joining) {
  const user = getUser();
  const events = getEvents();
  const ev = events.find(e => e.id === id);
  if (!ev || !user) return;
  const aEspera = joining && !hayHueco(ev, 1);                 // completo, cerrado o fuera de plazo: entra en la lista de espera
  const estabaEnEspera = !joining && hasMe(ev.espera);
  const avisarEspera = !joining && hasMe(ev.asistentes) && !!(ev.espera && ev.espera.trim());   // me salgo de un plan con lista de espera
  const parcial = joining ? aplicarUnirse(ev, user) : aplicarSalir(ev, user);
  setEvents(events.map(e => (e.id === id ? { ...e, ...parcial } : e)));
  (joining ? queueJoin : queueLeave)(ev);
  renderAll();
  showToast(joining
    ? (aEspera ? t('⏳ Estás en la lista de espera (puesto {n})', { n: puestoEnEspera(parcial.espera, user) }) : t('🤘 ¡Apuntado!'))
    : (estabaEnEspera ? t('Has salido de la lista de espera') : t('Te has quitado del plan')));
  scheduleFlush();
  if (joining && !aEspera) celebrar();
  if (avisarEspera) avisoEspera(ev);
}

/** Bandera "me interesa": marcar o desmarcar (privado; aparece en mi Perfil). */
function toggleInteres(id) {
  const ev = getEvents().find(e => e.id === id);
  if (!ev || !getUser()) return;
  const on = !ev.interes;
  setEvents(getEvents().map(e => (e.id === id ? { ...e, interes: on } : e)));
  queueFlag(ev, on);
  renderAll();
  showToast(on ? t('🚩 Marcado: lo tienes en tu Perfil') : t('Bandera quitada'));
  scheduleFlush();
}

/** Sube o baja mis acompañantes (+N) en un plan al que voy. */
function cambiarAcompanantes(id, delta) {
  const user = getUser();
  const ev = getEvents().find(e => e.id === id);
  if (!user || !ev) return;
  const actual = acompanantes(ev.asistentes, user);
  if (actual === null) return;
  const n = Math.max(0, Math.min(20, actual + delta));
  if (n === actual) return;
  if (delta > 0 && !hayHueco(ev, 1)) { showToast(plazoVencido(ev) ? t(REJECT_MSG.deadline) : t(REJECT_MSG.full), 'error'); return; }
  const texto = setAcompanantes(ev.asistentes, user, n);
  if (texto === null) return;
  setEvents(getEvents().map(e => (e.id === id ? { ...e, asistentes: texto } : e)));
  queuePlus(ev, n);
  renderAll();
  scheduleFlush();
}

// ── Imagen a pantalla completa ──────────────────────────
function abrirVisor(src, titulo) {
  if (!src) return;
  const img = $('visor-img');
  img.src = src;
  img.alt = titulo || '';
  $('visor-imagen').hidden = false;
  document.body.classList.add('visor-abierto');
}

function cerrarVisor() {
  $('visor-imagen').hidden = true;
  $('visor-img').removeAttribute('src');
  document.body.classList.remove('visor-abierto');
}

// ── Modal de evento ─────────────────────────────────────
let editingId = null;
let previewTimer;
let subiendoImagen = false;

/** Estado de la imagen del plan: el botón de quitarla solo sale si hay una, y el texto de ayuda cambia mientras se sube. */
function refrescarImagen(texto) {
  $('btn-imagen-quitar').hidden = !$('f-imagen').value;
  $('imagen-estado').textContent = texto || t('La imagen se reduce sola para que cargue rápido.');
}

/** Elegida una foto de la galería: se reduce en el dispositivo, se sube y su dirección queda guardada en el plan. */
async function subirImagenElegida(archivo) {
  if (!archivo) return;
  if (!navigator.onLine) { showToast(t('Sin conexión: no se puede subir la imagen ahora'), 'error'); return; }
  subiendoImagen = true;
  refrescarImagen(t('Subiendo imagen…'));
  const local = URL.createObjectURL(archivo);
  previewImg(local, true);                                    // se ve al momento, mientras sube
  try {
    const { imagen, mini } = await reducirConMiniatura(archivo);
    const url = await subirImagen(imagen, mini);
    $('f-imagen').value = url;
    previewImg(url, true);
    refrescarImagen(t('Imagen subida ✓'));
  } catch (err) {
    if (err instanceof AuthError) { subiendoImagen = false; return handleAuthLost(); }
    previewImg($('f-imagen').value, true);
    showToast(err.message === 'imagen' ? t('La imagen no es válida') : (err.message || t('No se pudo subir la imagen')), 'error');
    refrescarImagen();
  } finally {
    subiendoImagen = false;
    URL.revokeObjectURL(local);
  }
}

function previewImg(url, ya = false) {
  clearTimeout(previewTimer);
  const wrap = $('img-preview-wrap'), img = $('img-preview');
  wrap.classList.remove('visible', 'error');
  if (!url) return;
  const src = ytThumb(extractYtId(url)) || safeUrl(url);
  if (!src) { wrap.classList.add('visible', 'error'); return; }
  previewTimer = setTimeout(() => {
    img.onload = () => { wrap.classList.remove('error'); wrap.classList.add('visible'); };
    img.onerror = () => wrap.classList.add('visible', 'error');
    img.src = src;
  }, ya ? 0 : 500);
}

function openModal(id) {
  editingId = id || null;
  propuestaEnCurso = null;
  const user = getUser();
  const ev = id ? getEvents().find(e => e.id === id) : null;
  $('modal-title-text').textContent = ev ? t('✏️ Editar Evento') : t('🎸 Nueva Quedada');
  $('f-fecha').value = ev?.fecha || today();
  $('f-fecha-fin').value = ev?.fechaFin || '';
  fillTypeSelect(ev?.tipo);
  $('f-tipo').value = ev?.tipo || 'Concierto';
  $('f-evento').value = ev?.evento || '';
  $('f-sitio').value = ev?.sitio || '';
  $('f-propone').value = ev ? ev.propone || '' : user?.nombre || '';
  $('f-previa').value = ev?.previa || '';
  $('f-asistentes').value = ev ? ev.asistentes || '' : user?.nombre || '';
  $('f-espera').value = ev?.espera || '';
  refrescarPersonas();
  $('f-imagen').value = ev?.imagen || '';
  $('f-youtube').value = ev?.youtube || '';
  $('f-tickets').value = ev?.tickets || '';
  $('f-limite-on').checked = !!ev?.limite;
  $('f-limite').value = ev?.limite || '';
  $('f-limite-wrap').hidden = !ev?.limite;
  $('f-cerrado').checked = !!ev?.cerrado;
  $('f-plazo-on').checked = !!ev?.fechaLimite;
  $('f-plazo').value = ev?.fechaLimite || '';
  $('f-plazo-wrap').hidden = !ev?.fechaLimite;
  refrescarEspera();
  $('f-sin-aviso').checked = false;
  $('grupo-sin-aviso').hidden = !!ev || !isAdmin();   // solo al crear: después el aviso ya habrá salido
  previewImg(ev?.imagen || '', true);
  refrescarImagen();
  $('modal-overlay').classList.add('open');
  $('f-evento').focus();
}

/** El cuadro de la lista de espera solo sale si el plan tiene algo que la justifique (límite, plazo, completo) o ya hay gente en ella. */
function refrescarEspera() {
  $('grupo-espera').hidden = !($('f-limite-on').checked || $('f-plazo-on').checked || $('f-cerrado').checked || $('f-espera').value.trim());
}

/** Al salirte de un plan con lista de espera: nadie entra solo, así que hay que avisar a quien espera y al organizador. */
function avisoEspera(ev) {
  $('espera-mensaje').textContent = t('POR FAVOR, HABLA CON LOS DE LA LISTA DE ESPERA, EN ORDEN, PARA SABER QUIÉN COGERÁ TU POSICIÓN Y COMÉNTASELO AL OWNER DEL PLAN PARA QUE LO MODIFIQUE.');
  const lista = getAttendees(ev.espera).map((a, i) => `<li>${escHtml(a)}</li>`).join('');
  $('espera-nombres').innerHTML = `<div class="espera-titulo">⏳ ${t('Lista de espera, en orden:')}</div><ol>${lista}</ol>`
    + (ev.propone ? `<div class="espera-propone">${t('Propone')}: <strong>${escHtml(ev.propone)}</strong></div>` : '');
  $('espera-overlay').classList.add('open');
}

function closeModal() {
  $('modal-overlay').classList.remove('open');
  editingId = null;
}

/** Acepta solo http(s) en los campos de enlace; avisa si hay alguno inválido. */
function readUrlField(id, label) {
  const raw = $(id).value.trim();
  if (!raw) return '';
  const url = safeUrl(raw);
  if (!url) throw new Error(t('{campo}: el enlace debe empezar por http:// o https://', { campo: t(label) }));
  return url;
}

function saveEvent() {
  if (subiendoImagen) { showToast(t('Espera a que termine de subirse la imagen'), 'error'); return; }
  const fecha = $('f-fecha').value;
  const evento = $('f-evento').value.trim();
  if (!parseDate(fecha) || !evento) { showToast(t('Fecha y evento son obligatorios'), 'error'); return; }
  const fechaFin = $('f-fecha-fin').value;
  if (fechaFin && (!parseDate(fechaFin) || fechaFin <= fecha)) {
    showToast(t('La fecha fin debe ser posterior a la de inicio'), 'error');
    return;
  }
  let data;
  try {
    data = {
      fecha, fechaFin, evento,
      tipo: $('f-tipo').value,
      sitio: $('f-sitio').value.trim(),
      propone: $('f-propone').value.trim(),
      previa: $('f-previa').value.trim(),
      asistentes: $('f-asistentes').value.trim(),
      espera: $('f-espera').value.trim(),
      imagen: readUrlField('f-imagen', 'Imagen'),
      youtube: readUrlField('f-youtube', 'YouTube'),
      tickets: readUrlField('f-tickets', 'Entradas'),
      limite: $('f-limite-on').checked ? Math.floor(Number($('f-limite').value)) || null : null,
      cerrado: $('f-cerrado').checked,
      fechaLimite: $('f-plazo-on').checked ? $('f-plazo').value : '',
    };
    if ($('f-plazo-on').checked && !parseDate(data.fechaLimite)) throw new Error(t('Pon la fecha límite para apuntarse, o desmarca la casilla'));
    if (data.fechaLimite && data.fechaLimite > (data.fechaFin || data.fecha)) throw new Error(t('La fecha límite no puede ser posterior al plan'));
    if ($('f-limite-on').checked && !data.limite) throw new Error(t('Pon cuántas personas caben, o desmarca el límite'));
  } catch (e) {
    showToast(e.message, 'error');
    return;
  }

  const events = getEvents().slice();
  const idx = editingId ? events.findIndex(e => e.id === editingId) : -1;
  const previous = idx >= 0 ? events[idx] : undefined;
  if (previous && !Object.keys(diffEvent(previous, { ...previous, ...data })).length) { closeModal(); return; }   // sin cambios
  const saved = previous ? { ...previous, ...data } : { id: uid(), ...data, mio: true };   // lo que creo yo lo puedo borrar
  if (!previous && isAdmin() && $('f-sin-aviso').checked) saved.sinAviso = true;
  const propuesta = !previous && propuestaEnCurso;
  if (previous) events[idx] = saved; else events.push(saved);
  setEvents(events);
  queueUpsert(saved, previous);
  if (propuesta) darPorAceptada(propuesta);
  showToast(previous ? t('✅ Evento actualizado') : t('🤘 Evento añadido'));
  closeModal();
  renderAll();
  scheduleFlush();
}

function deleteEvent(id) {
  const ev = getEvents().find(e => e.id === id);
  if (!ev || !(isAdmin() || ev.mio) || (ev.tipo === 'Eventos Darkcelona' && !isComite())) return;
  if (!confirm(t('¿Eliminar este evento? Desaparecerá para todo el grupo (queda anotado en el registro y un admin puede deshacerlo).'))) return;
  queueDelete(ev);
  setEvents(getEvents().filter(e => e.id !== id));
  renderAll();
  showToast(t('🗑️ Evento eliminado'));
  scheduleFlush();
}

// ── Acceso con código ───────────────────────────────────
async function enterWithCode(code) {
  if (!code) return;
  setCode(code);
  if (!isConfigured()) { showAccess(t('La app todavía no está conectada al servidor. Avisa a un admin.')); return; }
  $('access-msg').textContent = t('Comprobando…');
  try {
    await syncNow();
  } catch (err) {
    clearSession();
    showAccess(err instanceof AuthError ? t('Ese código no es válido o ya no está activo. Pide uno nuevo a un admin.') : t('No se pudo conectar. Revisa tu conexión e inténtalo de nuevo.'));
    return;
  }
  hideAccess();
  applyUserUI();
  renderAll();
  showToast(t('¡Hola, {nombre}! 🤘', { nombre: getUser().nombre }));
}

// ── PWA ─────────────────────────────────────────────────
let deferredPrompt = null;

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredPrompt = e;
  if (!lsGet('darkcelona-pwa-dismissed')) $('pwa-banner').hidden = false;
});

async function installPWA() {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  if (outcome === 'accepted') showToast(t('📲 App instalada'));
  deferredPrompt = null;
  $('pwa-banner').hidden = true;
  lsSet('darkcelona-pwa-dismissed', '1');
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js');
  } catch (e) {
    console.warn('Service Worker no disponible (sirve la app por HTTPS o localhost):', e.message);
    return;
  }
  // Cuando una versión nueva toma el control, recarga una vez para usarla.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    // Si está rellenando un plan, se espera a que lo cierre para no perderle lo escrito
    const recargar = () => {
      if (document.getElementById('modal-overlay')?.classList.contains('open')) return setTimeout(recargar, 3000);
      location.reload();
    };
    recargar();
  });
  // Buscar versión nueva al volver a la app y cada 30 minutos (publicar-web.sh cambia la versión del SW en cada publicación).
  const buscar = () => reg.update().catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) buscar(); });
  setInterval(buscar, 30 * 60 * 1000);
}

// ── Eventos globales (delegación) ───────────────────────
const actions = {
  'new-event': () => openModal(),
  'close-modal': closeModal,
  'save-event': saveEvent,
  'lista-add': el => abrirLista(el.dataset.kind),
  'lista-edit': el => abrirLista(el.dataset.kind, el.dataset.id),
  'lista-del': el => borrarLista(el.dataset.kind, el.dataset.id),
  'lista-guardar': guardarLista,
  'lista-cerrar': cerrarLista,
  'edit': el => openModal(el.dataset.id),
  'delete': el => deleteEvent(el.dataset.id),
  'join': el => toggleGoing(el.dataset.id, true),
  'leave': el => toggleGoing(el.dataset.id, false),
  'toggle': el => toggleAttendees(el),
  'espera-cerrar': () => $('espera-overlay').classList.remove('open'),
  'imagen-ver': el => abrirVisor(el.dataset.src, el.dataset.titulo),
  'visor-cerrar': () => cerrarVisor(),
  'imagen-elegir': () => $('f-imagen-archivo').click(),
  'imagen-quitar': () => { $('f-imagen').value = ''; previewImg('', true); refrescarImagen(); },
  'flag': el => toggleInteres(el.dataset.id),
  'plus-mas': el => cambiarAcompanantes(el.dataset.id, 1),
  'plus-menos': el => cambiarAcompanantes(el.dataset.id, -1),
  'sync': () => runSync(true),
  'search-clear': el => { const inp = el.parentNode.querySelector('input'); inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); },   // la crucecita propia: iOS no enseña la suya con el campo personalizado
  'goto-profile': () => selectTab('perfil'),
  'goto-admin': () => selectTab('admin'),
  'goto-comite': () => { selectTab('comite'); window.scrollTo({ top: 0 }); },
  'proponer': () => abrirPropuestas(),
  'prop-cerrar': () => cerrarPropuestas(),
  'prop-enviar': () => enviarPropuesta(),
  'goto-novedades': () => selectTab('novedades'),
  'goto-quedadas': () => { selectTab('quedadas'); window.scrollTo({ top: 0, behavior: 'smooth' }); },
  'calendar': el => abrirCalendario(el.dataset.id),
  'cal-elegir': el => elegirCalendario(el.dataset.via),
  'cal-cerrar': cerrarCalendario,
  'cal-reset': () => { resetearCalendario(); renderProfile(true); },
  'cumple-dismiss': () => ocultarAvisoHoy(),
  'history-more': async () => {
    const pintar = () => { if (currentTab === 'historial') renderHistorial(); };
    pintar();                                                      // muestra "Cargando…" en el botón
    try { const p = loadHistoryPage(false); pintar(); await p; } catch (err) { if (err instanceof AuthError) return handleAuthLost(); }
    pintar();
  },
  'perfil-filtro': el => { profileState.filtro = profileState.filtro === el.dataset.f ? '' : el.dataset.f; renderProfile(true); },
  'profile-more': () => { profileState.pastLimit += 30; renderProfile(true); },
  'logout': () => { if (confirm(t('¿Cerrar sesión en este dispositivo? Tendrás que volver a entrar con tu enlace personal.'))) logout(t('Has cerrado sesión.')); },
  'install': installPWA,
  'pwa-dismiss': () => { $('pwa-banner').hidden = true; lsSet('darkcelona-pwa-dismissed', '1'); },
};

document.addEventListener('click', e => {
  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const name = actionEl.dataset.action;
    if (actions[name]) { actions[name](actionEl); return; }
    if (name.startsWith('admin-')) { adminAction(name, actionEl); return; }
    if (name.startsWith('dc-')) { comiteAction(name, actionEl); return; }
  }
  const tab = e.target.closest('.nav-tab');
  if (tab) { selectTab(tab.dataset.tab); return; }
  const chip = e.target.closest('.filter-chip');
  if (chip) selectFilter(chip);
});

document.addEventListener('submit', e => {
  if (e.target.id === 'admin-new') { e.preventDefault(); adminCreate(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'log-filter') setLogFilter(e.target.value);
});

$('modal-overlay').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });
$('cal-overlay').addEventListener('click', e => { if (e.target === e.currentTarget) cerrarCalendario(); });
$('visor-imagen').addEventListener('click', cerrarVisor);       // tocar en cualquier sitio la cierra
// Si una miniatura no existe (o falla), la tarjeta usa la imagen completa. Los errores de <img> no suben: se escuchan en captura.
document.addEventListener('error', e => {
  const img = e.target;
  if (img instanceof HTMLImageElement && img.dataset.completa) { const src = img.dataset.completa; delete img.dataset.completa; img.src = src; }
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('visor-imagen').hidden) return cerrarVisor(); cerrarComite(); cerrarPropuestas(); $('espera-overlay').classList.remove('open'); cerrarVisor(); closeModal(); cerrarCalendario(); } });
initListas(renderAll);
initComite({ alPerderAcceso: handleAuthLost, verImagen: abrirVisor, alAceptar: crearDesdePropuesta, alResolver: () => runSync(false) });
initPropuestas({ alPerderAcceso: handleAuthLost });
$('lista-form').addEventListener('submit', e => { e.preventDefault(); guardarLista(); });
$('event-form').addEventListener('submit', e => { e.preventDefault(); saveEvent(); });
$('access-form').addEventListener('submit', e => {
  e.preventDefault();
  const input = $('access-code');
  const code = extraerCodigo(input.value);          // vale pegar el enlace entero o solo el código
  input.value = '';
  enterWithCode(code);
});
initPersonas($('f-asistentes'), $('personas-caja'));
['f-limite-on', 'f-plazo-on', 'f-cerrado'].forEach(id => $(id).addEventListener('change', refrescarEspera));
$('f-plazo-on').addEventListener('change', e => { $('f-plazo-wrap').hidden = !e.target.checked; if (e.target.checked && !$('f-plazo').value) $('f-plazo').value = $('f-fecha').value; });
$('f-limite-on').addEventListener('change', e => { $('f-limite-wrap').hidden = !e.target.checked; if (e.target.checked) $('f-limite').focus(); });
$('f-imagen-archivo').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; subirImagenElegida(f); });
$('search-input').addEventListener('input', e => { filters.search = e.target.value; renderEvents(); });
// La búsqueda del historial la hace el servidor; se espera a que la persona deje de escribir para no preguntar en cada tecla.
let historySearchTimer;
$('hist-search').addEventListener('input', e => {
  clearTimeout(historySearchTimer);
  const q = e.target.value.trim();
  historySearchTimer = setTimeout(async () => {
    try { const p = loadHistoryPage(true, q); renderHistorial(); await p; } catch (err) { if (err instanceof AuthError) return handleAuthLost(); }
    if (currentTab === 'historial') renderHistorial();
  }, 450);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !isLoggedIn()) return;
  renderEvents();
  renderCumpleBanner();                          // por si ha cambiado el día desde la última vez
  if (currentTab === 'comite') refrescarComite(); // por si alguien se ha apuntado a un evento mientras tanto
  if (Date.now() - lastSyncAt > SYNC_MIN_INTERVAL_MS) runSync(false);   // trae lo que hayan cambiado otras personas
});
window.addEventListener('online', () => { if (isLoggedIn() && pendingCount()) runSync(false); });

// ── Arranque ────────────────────────────────────────────
/** El enlace personal lleva el código en la parte `#acceso=…`, que nunca viaja al servidor. */
function takeCodeFromLink() {
  const m = location.hash.match(/[#&]acceso=([^&]+)/);
  if (!m) return false;
  setCode(decodeURIComponent(m[1]));
  history.replaceState(null, '', location.pathname + location.search);   // el código no se queda en la barra de direcciones
  return true;
}

/** Solo en desarrollo (localhost): conecta sola con la API simulada que haya arrancado abrir-local.bat. */
async function devAutoConnect() {
  if (!EN_LOCAL) return;
  try {
    const r = await fetch('/__dev-config.json', { cache: 'no-store' });
    if (!r.ok) { setDevApiUrl(''); return; }           // no hay simulador: se olvida cualquier desvío anterior y manda config.js
    const { apiUrl, token } = await r.json();
    setDevApiUrl(apiUrl || '');
    if (token && !getCode()) setCode(token);          // sin enlace personal, entra como admin de pruebas
  } catch { setDevApiUrl(''); }
}

async function start() {
  traducirDom();
  iniciarSelectores();
  registerSW();
  const fromLink = takeCodeFromLink();
  await devAutoConnect();

  if (!isConfigured()) { renderAll(); showAccess(t('La app todavía no está conectada al servidor. Avisa a un admin.')); return; }
  if (!getCode()) { renderAll(); showAccess(t('Para entrar necesitas tu enlace personal. Pídeselo a un admin del grupo.')); return; }

  hideAccess();
  applyUserUI();
  renderAll();                                   // primero lo que haya en el dispositivo
  if (fromLink && !getUser()) $('access-msg').textContent = '';
  await runSync(false);                          // y enseguida lo último del Excel
  if (fromLink && getUser()) showToast(t('¡Hola, {nombre}! 🤘', { nombre: getUser().nombre }));
}

start();
