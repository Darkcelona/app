// Sección del comité de "Eventos Darkcelona": líderes, resumen, cobros, gastos y tareas de cada evento.
// Solo en español (como el panel de Admin). Necesita conexión: el dinero no se guarda "para enviar luego".
import { escHtml, safeUrl, parseDate, today } from './utils.js';
import { MONTHS_ES } from './config.js';
import { comiteCall, AuthError } from './api.js';
import { $, showToast } from './ui.js';
import { reducirImagen, aBase64 } from './imagen.js';
import { cuentas, euros, cent } from './comite-calc.js';

const state = { datos: null, abierto: null, pestana: 'resumen', error: '', cargando: false, historial: null, form: null, ocupado: false };
let escrituras = 0;     // para descartar un refresco que llegue después de haber guardado algo
let alPerderAcceso = () => {};
let verImagen = () => {};
let alAceptar = () => {};
let alResolver = () => {};

export function initComite(opciones) {
  alPerderAcceso = opciones.alPerderAcceso;
  verImagen = opciones.verImagen;
  alAceptar = opciones.alAceptar;
  alResolver = opciones.alResolver;
  $('dc-form').addEventListener('submit', e => { e.preventDefault(); guardarFormulario(); });
  $('dc-overlay').addEventListener('click', e => { if (e.target === e.currentTarget) cerrarFormulario(); });
  $('dc-form').addEventListener('change', e => { if (e.target.id === 'dc-foto') subirFoto(e.target); });
}

export function resetComite() {
  Object.assign(state, { datos: null, abierto: null, pestana: 'resumen', error: '', historial: null, form: null });
  $('comite-view').innerHTML = '';
  cerrarFormulario();
}

async function llamar(cmd, extra) {
  try {
    return await comiteCall(cmd, extra);
  } catch (err) {
    if (err instanceof AuthError) { alPerderAcceso(); throw err; }
    if (err.message === 'forbidden') throw new Error('Ya no formas parte del comité');
    if (err instanceof TypeError || !navigator.onLine) throw new Error('Sin conexión: inténtalo cuando vuelvas a tener red');
    throw err;
  }
}

export async function loadComite() {
  state.cargando = true;
  render();
  try {
    state.datos = await llamar('estado');
    state.error = '';
  } catch (err) {
    state.error = err.message;
    if (/comité/.test(err.message)) state.datos = null;
  }
  state.cargando = false;
  render();
}

/** Al volver a la app: trae quién se ha apuntado mientras tanto, sin "Cargando…" y sin borrar un precio a medio escribir. */
export async function refrescarComite() {
  if (!state.datos || state.cargando || state.ocupado) return;
  const antes = escrituras;
  let datos;
  try { datos = await llamar('estado'); } catch { return; }       // sin red: se queda lo que había
  if (!state.datos || state.ocupado || antes !== escrituras) return;
  state.datos = datos;
  state.error = '';
  const campo = $('dc-precio');
  const escrito = campo && campo.value !== campo.defaultValue ? campo.value : null;
  render();
  if (escrito !== null && $('dc-precio')) $('dc-precio').value = escrito;
}

// ── Pintar ──────────────────────────────────────────────
const idDe = ev => ev.dcId || ev.eventoId;
const actual = () => state.datos?.eventos.find(e => idDe(e) === state.abierto || e.eventoId === state.abierto);
const titulo = ev => String(ev.titulo || '').split('\n')[0];
function fechaTxt(iso) {
  const d = parseDate(iso);
  return d ? `${d.getDate()} ${MONTHS_ES[d.getMonth()]} ${d.getFullYear()}` : '';
}
const barra = p => `<div class="dc-barra" role="progressbar" aria-valuenow="${Math.round(p * 100)}" aria-valuemin="0" aria-valuemax="100"><div style="width:${(p * 100).toFixed(1)}%"></div></div>`;
const vacio = texto => `<div class="empty-state small"><div class="empty-text">${texto}</div></div>`;
const cifra = (valor, texto, clase = '') => `<div class="stat-card"><div class="stat-num ${clase}">${valor}</div><div class="stat-label">${texto}</div></div>`;

const lideres = ev => ev.lideres || [];
const nombresLideres = ev => lideres(ev).map(l => escHtml(l.nombre)).join(', ');
const soyLider = ev => lideres(ev).some(l => l.id === state.datos.yo);

function cajaLideres(ev) {
  const soy = soyLider(ev);
  return `
    <div class="dc-persona dc-lideres">
      <div class="dc-fila">
        <div class="dc-main">⭐ ${lideres(ev).length > 1 ? 'Líderes' : 'Líder'}: ${nombresLideres(ev) || '<span class="dc-nota">nadie todavía</span>'}</div>
        <button class="btn-sm" data-action="dc-lider">${soy ? 'Quitarme' : '⭐ Apuntarme'}</button>
      </div>
    </div>`;
}

function tarjeta(ev) {
  const c = cuentas(ev, state.datos.personas);
  return `
  <button type="button" class="dc-evento" data-action="dc-abrir" data-id="${escHtml(idDe(ev))}">
    <span class="dc-evento-fecha">${escHtml(fechaTxt(ev.fecha))}</span>
    <span class="dc-evento-titulo">${escHtml(titulo(ev))}</span>
    <span class="dc-evento-datos">⭐ ${nombresLideres(ev) || 'sin líder'}</span>
    <span class="dc-evento-datos">👥 ${c.cuotas}${c.precio === null ? ' · precio sin poner' : ` · ${euros(c.precio)} · cobrado ${euros(c.recaudado)} de ${euros(c.esperado)}`}${c.devolver ? ` · <em>devolver ${euros(c.devolver)}</em>` : ''}</span>
    ${c.precio === null ? '' : barra(c.progreso)}
  </button>`;
}

const propuestas = () => state.datos.propuestas || [];

function filaPropuesta(p) {
  const datos = [p.cuando && '📅 ' + p.cuando, p.sitio && '📍 ' + p.sitio, p.precio && '💶 ' + p.precio].filter(Boolean).map(escHtml).join(' · ');
  return `
  <div class="dc-propuesta">
    <div class="dc-main"><strong>${escHtml(p.idea)}</strong></div>
    <div class="dc-nota">Propone ${escHtml(p.nombre)} · ${escHtml(fechaTxt(p.fecha))}</div>
    ${datos ? `<div class="dc-nota">${datos}</div>` : ''}
    <div class="dc-propuesta-btns">
      <button class="btn-primary" data-action="dc-aceptar" data-id="${escHtml(p.id)}">🤘 Aceptar</button>
      <button class="btn-secondary" data-action="dc-descartar" data-id="${escHtml(p.id)}">Descartar</button>
    </div>
  </div>`;
}

function vistaPropuestas() {
  const pendientes = propuestas().filter(p => p.estado === 'pendiente'), resueltas = propuestas().filter(p => p.estado !== 'pendiente');
  return `
    ${pendientes.length ? `<div class="section-title section-title-first">🔔 Propuestas por resolver <span class="event-count">${pendientes.length}</span></div>${pendientes.map(filaPropuesta).join('')}` : ''}
    ${resueltas.length ? `<details class="dc-resueltas"><summary>Propuestas ya resueltas (${resueltas.length})</summary>${resueltas.map(p => `<div class="dc-nota">${p.estado === 'aceptada' ? '🤘' : '✖'} <strong>${escHtml(p.idea)}</strong> · de ${escHtml(p.nombre)} · ${p.estado} por ${escHtml(p.resueltaPor)}${p.motivo ? ' · ' + escHtml(p.motivo) : ''}</div>`).join('')}</details>` : ''}`;
}

function formDescarte(p) {
  abrirFormulario({
    tipo: 'descarte', existe: false, recibo: '', base: { id: p.id },
    titulo: '✖ Descartar propuesta',
    campos() {
      return `<div class="form-group full"><div class="dc-nota">${escHtml(p.idea)}</div></div>`
        + campo('Motivo (lo verá quien la propuso) *', '<textarea class="form-input" name="motivo" maxlength="500" required></textarea>');
    },
  });
}

function vistaLista() {
  const hoy = today();
  const proximos = state.datos.eventos.filter(e => !e.archivado && e.fecha >= hoy);
  const pasados = state.datos.eventos.filter(e => !proximos.includes(e)).reverse();
  return `
    ${vistaPropuestas()}
    <div class="section-title">🤘 Eventos Darkcelona <span class="event-count">${proximos.length}</span></div>
    ${proximos.map(tarjeta).join('') || vacio('No hay ninguno por venir. Los planes de tipo "Eventos Darkcelona" aparecen aquí solos.')}
    ${pasados.length ? `<div class="section-title">📜 Pasados <span class="event-count">${pasados.length}</span></div>${pasados.map(tarjeta).join('')}` : ''}`;
}

function vistaResumen(ev, c) {
  return `
    <div class="settings-card">
      <div class="settings-label">Precio por persona</div>
      <div class="dc-precio">
        <input class="form-input" id="dc-precio" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Sin poner" value="${c.precio === null ? '' : c.precio / 100}">
        <span>€</span>
        <button class="btn-primary" data-action="dc-precio">Guardar</button>
      </div>
    </div>
    <div class="stats-row dc-cifras">
      ${cifra(euros(c.recaudado), 'Recaudado', 'gold')}
      ${cifra(euros(c.pendiente), 'Pendiente de cobrar')}
      ${cifra(euros(c.esperado), 'Total esperado')}
      ${cifra(euros(c.gastado), 'Gastado')}
      ${cifra(euros(c.disponible), 'Disponible', c.disponible < 0 ? 'dc-mal' : 'gold')}
      ${cifra(c.cuotas, 'Personas')}
    </div>
    ${c.precio === null ? '' : `${barra(c.progreso)}<div class="dc-nota">${Math.round(c.progreso * 100)} % cobrado</div>`}
    ${c.devolver ? `<div class="dc-aviso">↩️ Hay ${euros(c.devolver)} por devolver. Míralo en Cobros.</div>` : ''}
    ${c.gastosPendientes ? `<div class="dc-aviso">🧾 Gastos sin pagar: ${euros(c.gastosPendientes)}</div>` : ''}
    ${ev.gastos.length && (c.sinFoto || c.sinLink) ? `<div class="dc-nota">Gastos sin foto del recibo: ${c.sinFoto} · sin link: ${c.sinLink}</div>` : ''}
    <div class="section-title">👛 Dinero que ha recibido cada uno</div>
    ${c.porCobrador.map(([n, v]) => `<div class="dc-fila"><div class="dc-main"><strong>${escHtml(n)}</strong></div><div class="dc-importe">${euros(v)}</div></div>`).join('') || vacio('Todavía no se ha cobrado nada.')}
    <div class="section-title">🕑 Cambios</div>
    ${state.historial === null ? `<button class="btn-secondary" data-action="dc-historial">Ver quién ha cambiado qué</button>`
      : state.historial.map(h => `<div class="dc-nota">${escHtml(h.fecha)} · <strong>${escHtml(h.usuario)}</strong> · ${escHtml(h.accion)} · ${escHtml(h.detalle)}</div>`).join('') || vacio('Sin cambios todavía.')}`;
}

const botonFoto = r => (r ? `<button class="btn-sm" data-action="dc-foto-ver" data-recibo="${escHtml(r)}" title="Ver la foto">🧾</button>` : '');

const apunte = k => `
  <div class="dc-apunte">
    <span>${k.importe < 0 ? '↩️ Devuelto' : '✔ Cobrado'} ${euros(Math.abs(cent(k.importe)))} · ${k.importe < 0 ? 'por' : 'recibe'} ${escHtml(k.cobrador || '—')} · ${escHtml(k.metodo)} · ${escHtml(fechaTxt(k.fecha))}</span>
    <span class="dc-apunte-btns">${botonFoto(k.recibo)}<button class="btn-sm" data-action="dc-cobro-editar" data-id="${escHtml(k.id)}" aria-label="Editar">✏️</button></span>
  </div>`;

const ETIQUETA = {
  pagado: p => `<span class="dc-chip ok">Pagado</span>`,
  pendiente: p => `<span class="dc-chip falta">Debe ${euros(p.falta)}</span>`,
  parcial: p => `<span class="dc-chip falta">Pagado, faltan ${euros(p.falta)}</span>`,
  sobra: p => `<span class="dc-chip devolver">Devolver ${euros(p.sobra)}</span>`,
  'sin-precio': () => '',
};

function filaPersona(p) {
  const boton = p.estado === 'pendiente' || p.estado === 'parcial' || p.estado === 'sin-precio'
    ? `<button class="btn-sm" data-action="dc-cobrar" data-id="${escHtml(p.id)}">💶 Cobrar</button>`
    : p.estado === 'sobra' ? `<button class="btn-sm" data-action="dc-devolver" data-id="${escHtml(p.id)}">↩️ Devolver</button>` : '';
  return `
  <div class="dc-persona">
    <div class="dc-fila">
      <div class="dc-main"><strong>${escHtml(p.nombre)}</strong>${p.cuotas > 1 ? ` <span class="dc-cuotas">× ${p.cuotas}</span>` : ''} ${ETIQUETA[p.estado](p)}${p.veces > 1 ? `<div class="dc-nota">⚠️ Aparece ${p.veces} veces en la lista de apuntados: revisad si son personas distintas.</div>` : ''}</div>
      ${boton}
    </div>
    ${p.cobros.map(apunte).join('')}
  </div>`;
}

function vistaCobros(ev, c) {
  const orden = { sobra: 0, parcial: 1, pendiente: 2, 'sin-precio': 3, pagado: 4 };
  const apuntados = [...c.apuntados].sort((a, b) => orden[a.estado] - orden[b.estado] || a.nombre.localeCompare(b.nombre, 'es'));
  const deben = c.apuntados.filter(p => p.falta > 0).length;
  return `
    ${c.precio === null ? '<div class="dc-aviso">Pon el precio por persona en Resumen para saber quién debe.</div>' : `<div class="dc-nota">${euros(c.precio)} por persona · ${deben} por cobrar</div>`}
    ${c.fuera.length ? `<div class="section-title section-title-first">↩️ Se han quitado habiendo pagado <span class="event-count">${c.fuera.length}</span></div>
      ${c.fuera.map(f => `<div class="dc-persona"><div class="dc-fila"><div class="dc-main"><strong>${escHtml(f.nombre)}</strong> <span class="dc-chip devolver">${f.pagado > 0 ? 'Pendiente de devolver ' + euros(f.pagado) : 'Revisar: ' + euros(f.pagado)}</span></div>
        ${f.pagado > 0 ? `<button class="btn-sm" data-action="dc-devolver" data-id="${escHtml(f.id)}">↩️ Devolver</button>` : ''}</div>${f.cobros.map(apunte).join('')}</div>`).join('')}` : ''}
    ${c.avisos.length ? `<div class="section-title">👋 Se han quitado sin pagar <span class="event-count">${c.avisos.length}</span></div>
      ${c.avisos.map(a => `<div class="dc-fila"><div class="dc-main">${escHtml(a.nombre)}</div><button class="btn-sm" data-action="dc-aviso-quitar" data-clave="${escHtml(a.clave)}">Quitar aviso</button></div>`).join('')}` : ''}
    <div class="section-title">👥 Apuntados <span class="event-count">${c.cuotas}</span></div>
    ${apuntados.map(filaPersona).join('') || vacio(ev.borrado ? 'El plan se ha borrado de la agenda.' : 'Todavía no se ha apuntado nadie.')}`;
}

function vistaGastos(ev, c) {
  return `
    <div class="dc-cabecera"><div class="dc-nota">Total ${euros(c.gastado)} · pagado ${euros(c.gastado - c.gastosPendientes)} · pendiente ${euros(c.gastosPendientes)}</div>
      <button class="btn-primary" data-action="dc-gasto-nuevo">＋ Gasto</button></div>
    ${ev.gastos.map(g => `
      <div class="dc-persona">
        <div class="dc-fila">
          <div class="dc-main"><strong>${escHtml(g.concepto)}</strong> <span class="dc-chip ${g.estado === 'pagado' ? 'ok' : 'falta'}">${g.estado === 'pagado' ? 'Pagado' : 'Pendiente'}</span></div>
          <div class="dc-importe">${euros(cent(g.importe))}</div>
        </div>
        <div class="dc-apunte">
          <span>${escHtml(g.categoria)}${g.responsable ? ' · ' + escHtml(g.responsable) : ''}${g.info ? ' · ' + escHtml(g.info) : ''}${safeUrl(g.link) ? ` · <a href="${escHtml(safeUrl(g.link))}" target="_blank" rel="noopener noreferrer">🔗 dónde se compró</a>` : ''}</span>
          <span class="dc-apunte-btns">${botonFoto(g.recibo)}<button class="btn-sm" data-action="dc-gasto-editar" data-id="${escHtml(g.id)}" aria-label="Editar">✏️</button></span>
        </div>
      </div>`).join('') || vacio('Sin gastos todavía.')}`;
}

const ESTADOS_TAREA = { pendiente: 'Pendiente', curso: 'En curso', hecha: 'Hecha' };

function vistaTareas(ev, c) {
  const hoy = today();
  return `
    <div class="dc-cabecera"><div class="dc-nota">${c.tareasPendientes} por hacer de ${ev.tareas.length}</div><button class="btn-primary" data-action="dc-tarea-nueva">＋ Tarea</button></div>
    ${ev.tareas.map(t => `
      <div class="dc-persona${t.estado === 'hecha' ? ' hecha' : ''}">
        <div class="dc-fila">
          <button type="button" class="dc-check" data-action="dc-tarea-check" data-id="${escHtml(t.id)}" aria-pressed="${t.estado === 'hecha'}" aria-label="Marcar como hecha">${t.estado === 'hecha' ? '✔' : ''}</button>
          <div class="dc-main"><strong>${escHtml(t.tarea)}</strong>${t.estado === 'curso' ? ' <span class="dc-chip falta">En curso</span>' : ''}</div>
          <button class="btn-sm" data-action="dc-tarea-editar" data-id="${escHtml(t.id)}" aria-label="Editar">✏️</button>
        </div>
        <div class="dc-apunte"><span>${escHtml(t.responsable || 'Por asignar')}${t.fechaLimite ? ` · <span class="${t.estado !== 'hecha' && t.fechaLimite < hoy ? 'dc-mal' : ''}">antes del ${escHtml(fechaTxt(t.fechaLimite))}</span>` : ''}${t.notas ? ' · ' + escHtml(t.notas) : ''}</span></div>
      </div>`).join('') || vacio('Sin tareas todavía.')}`;
}

export function render() {
  const view = $('comite-view');
  const aviso = state.error ? `<div class="sync-bar err"><span class="sync-text err">⚠️ ${escHtml(state.error)}</span><button class="sync-btn" data-action="dc-recargar">↻ Reintentar</button></div>` : '';
  if (!state.datos) { view.innerHTML = aviso || vacio(state.cargando ? 'Cargando…' : ''); return; }
  const ev = state.abierto ? actual() : null;
  if (!ev) { state.abierto = null; view.innerHTML = aviso + vistaLista(); return; }
  const c = cuentas(ev, state.datos.personas);
  const pestanas = [['resumen', 'Resumen'], ['cobros', 'Cobros'], ['gastos', 'Gastos'], ['tareas', 'Tareas']];
  const vista = { resumen: vistaResumen, cobros: vistaCobros, gastos: vistaGastos, tareas: vistaTareas }[state.pestana];
  view.innerHTML = `${aviso}
    <button type="button" class="btn-secondary dc-volver" data-action="dc-volver">← Todos los eventos</button>
    <div class="dc-titulo">${escHtml(titulo(ev))}</div>
    <div class="dc-nota">${escHtml(fechaTxt(ev.fecha))}${ev.borrado ? ' · borrado de la agenda' : ''}</div>
    ${cajaLideres(ev)}
    <div class="dc-pestanas" role="tablist">${pestanas.map(([k, n]) => `<button type="button" role="tab" class="filter-chip-dc${state.pestana === k ? ' active' : ''}" aria-selected="${state.pestana === k}" data-action="dc-pestana" data-p="${k}">${n}</button>`).join('')}</div>
    ${vista(ev, c)}`;
}

// ── Formularios ─────────────────────────────────────────
const opciones = (lista, elegido) => lista.map(([v, n]) => `<option value="${escHtml(v)}"${v === elegido ? ' selected' : ''}>${escHtml(n)}</option>`).join('');
const campo = (etiqueta, html, full = true) => `<div class="form-group${full ? ' full' : ''}"><label class="form-label">${etiqueta}</label>${html}</div>`;

/** Miembros del comité para elegir, conservando el que ya tuviera el apunte aunque haya salido del comité. */
function listaMiembros(actualId, actualNombre, vacia) {
  const lista = state.datos.miembros.map(m => [m.id, m.nombre]);
  if (actualId && !lista.some(([id]) => id === actualId)) lista.push([actualId, actualNombre]);
  return vacia ? [['', vacia], ...lista] : lista;
}

const campoFoto = () => `
  <div class="form-group full">
    <label class="form-label">Foto del recibo</label>
    <input type="file" id="dc-foto" accept="image/*" hidden>
    <div class="imagen-botones">
      <button type="button" class="btn-secondary" data-action="dc-foto-elegir">📷 ${state.form.recibo ? 'Cambiar foto' : 'Añadir foto'}</button>
      ${state.form.recibo ? `<button type="button" class="btn-secondary" data-action="dc-foto-ver" data-recibo="${escHtml(state.form.recibo)}">Ver</button>
      <button type="button" class="btn-secondary btn-danger" data-action="dc-foto-quitar">Quitar</button>` : ''}
    </div>
    <div class="form-hint" id="dc-foto-estado">${state.form.recibo ? 'Foto adjunta ✓' : 'Solo la ve el comité.'}</div>
  </div>`;

function abrirFormulario(form) {
  state.form = form;
  $('dc-form-title').textContent = form.titulo;
  $('dc-form').innerHTML = form.campos();
  $('dc-borrar').hidden = !form.existe;
  $('dc-overlay').classList.add('open');
}

export function cerrarFormulario() {
  state.form = null;
  $('dc-overlay')?.classList.remove('open');
}

function formCobro(persona, apunteAntes, devolucion) {
  const k = apunteAntes;
  const importe = k ? Math.abs(cent(k.importe)) : devolucion ? (persona.sobra ?? persona.pagado) : persona.falta || 0;
  const yo = state.datos.miembros.some(m => m.id === state.datos.yo) ? state.datos.yo : '';
  abrirFormulario({
    tipo: 'cobro', existe: !!k, recibo: k?.recibo || '', signo: devolucion ? -1 : 1,
    base: { id: k?.id || crypto.randomUUID(), usuarioId: k ? k.usuarioId : persona.usuarioId, clave: k ? k.clave : persona.clave, nombre: k ? k.nombre : persona.nombre },
    titulo: `${devolucion ? '↩️ Devolver a' : '💶 Cobro de'} ${k ? k.nombre : persona.nombre}`,
    campos() {
      return campo('Importe (€) *', `<input class="form-input" name="importe" type="number" min="0" step="0.01" inputmode="decimal" value="${importe ? importe / 100 : ''}" required>`, false)
        + campo('Fecha', `<input class="form-input" name="fecha" type="date" value="${escHtml(k?.fecha || today())}">`, false)
        + campo(devolucion ? 'Quién lo devuelve *' : 'Quién ha recibido el dinero *', `<select class="form-input" name="cobradorId">${opciones(listaMiembros(k?.cobradorId, k?.cobrador), k ? k.cobradorId : yo)}</select>`)
        + campo('Cómo', `<select class="form-input" name="metodo">${opciones(state.datos.metodos.map(m => [m, m]), k?.metodo || 'Bizum')}</select>`)
        + campoFoto();
    },
  });
}

function formGasto(g) {
  abrirFormulario({
    tipo: 'gasto', existe: !!g, recibo: g?.recibo || '', base: { id: g?.id || crypto.randomUUID() },
    titulo: g ? '✏️ Editar gasto' : '🧾 Nuevo gasto',
    campos() {
      return campo('Concepto *', `<input class="form-input" name="concepto" maxlength="160" value="${escHtml(g?.concepto || '')}" required>`)
        + campo('Cantidad (€) *', `<input class="form-input" name="importe" type="number" min="0" step="0.01" inputmode="decimal" value="${g ? g.importe : ''}" required>`, false)
        + campo('Estado', `<select class="form-input" name="estado">${opciones([['pendiente', 'Pendiente'], ['pagado', 'Pagado']], g?.estado || 'pagado')}</select>`, false)
        + campo('Categoría', `<select class="form-input" name="categoria">${opciones(state.datos.categorias.map(x => [x, x]), g?.categoria || 'Otros')}</select>`, false)
        + campo('Responsable', `<select class="form-input" name="responsableId">${opciones(listaMiembros(g?.responsableId, g?.responsable, 'Por asignar'), g ? g.responsableId || '' : state.datos.yo)}</select>`, false)
        + campo('Más info', `<textarea class="form-input" name="info">${escHtml(g?.info || '')}</textarea>`)
        + campo('Link (dónde se ha comprado)', `<input class="form-input" name="link" type="url" placeholder="https://…" value="${escHtml(g?.link || '')}">`)
        + campoFoto();
    },
  });
}

function formTarea(t) {
  abrirFormulario({
    tipo: 'tarea', existe: !!t, recibo: '', base: { id: t?.id || crypto.randomUUID() },
    titulo: t ? '✏️ Editar tarea' : '📌 Nueva tarea',
    campos() {
      return campo('Tarea *', `<input class="form-input" name="tarea" maxlength="200" value="${escHtml(t?.tarea || '')}" required>`)
        + campo('Responsable', `<select class="form-input" name="responsableId">${opciones(listaMiembros(t?.responsableId, t?.responsable, 'Por asignar'), t?.responsableId || '')}</select>`, false)
        + campo('Estado', `<select class="form-input" name="estado">${opciones(Object.entries(ESTADOS_TAREA), t?.estado || 'pendiente')}</select>`, false)
        + campo('Fecha límite', `<input class="form-input" name="fechaLimite" type="date" value="${escHtml(t?.fechaLimite || '')}">`)
        + campo('Notas', `<textarea class="form-input" name="notas">${escHtml(t?.notas || '')}</textarea>`);
    },
  });
}

const refActual = () => { const ev = actual(); return { dcId: ev.dcId, eventoId: ev.eventoId }; };

/** Envía un cambio; el servidor contesta con todo al día. */
async function enviar(cmd, extra, mensaje) {
  if (state.ocupado) return false;
  state.ocupado = true;
  const eventoId = actual()?.eventoId;
  try {
    state.datos = await llamar(cmd, extra);
    escrituras++;
    const ev = state.datos.eventos.find(e => idDe(e) === state.abierto || (eventoId && e.eventoId === eventoId));
    if (ev) state.abierto = idDe(ev);       // la primera vez que se apunta algo, el evento estrena ficha
    state.historial = null;
    state.error = '';
    showToast(mensaje);
    render();
    return true;
  } catch (err) {
    showToast('❌ ' + err.message, 'error');
    return false;
  } finally {
    state.ocupado = false;
  }
}

async function guardarFormulario() {
  const f = state.form;
  if (!f) return;
  if (f.subiendo) { showToast('Espera a que termine de subirse la foto', 'error'); return; }
  const data = { ...f.base, ...Object.fromEntries(new FormData($('dc-form'))), recibo: f.recibo };
  if (f.tipo === 'descarte') {
    if (!data.motivo.trim()) { showToast('Escribe el motivo', 'error'); return; }
    if (await enviar('propuesta.resolver', { id: data.id, aceptada: false, motivo: data.motivo }, 'Propuesta descartada')) { cerrarFormulario(); alResolver(); }
    return;
  }
  if (f.tipo !== 'tarea') {
    const n = Number(data.importe);
    if (!(n > 0)) { showToast('Pon un importe mayor que cero', 'error'); return; }
    data.importe = n * (f.signo || 1);
  }
  if (f.tipo === 'gasto' && !data.concepto.trim()) { showToast('Pon el concepto', 'error'); return; }
  if (f.tipo === 'tarea' && !data.tarea.trim()) { showToast('Escribe la tarea', 'error'); return; }
  if (f.tipo === 'gasto' && data.link && !safeUrl(data.link)) { showToast('El link debe empezar por http:// o https://', 'error'); return; }
  if (await enviar(`${f.tipo}.guardar`, { ref: refActual(), data }, '✓ Guardado')) cerrarFormulario();
}

async function subirFoto(input) {
  const archivo = input.files[0];
  const f = state.form;
  if (!archivo || !f) return;
  f.subiendo = true;
  $('dc-foto-estado').textContent = 'Subiendo foto…';
  try {
    const blob = await reducirImagen(archivo);
    const r = await llamar('recibo.subir', { mime: blob.type || 'image/jpeg', datos: await aBase64(blob) });
    f.recibo = r.recibo;
    if (state.form === f) repintarFoto();
  } catch (err) {
    showToast(err.message === 'imagen' ? 'La imagen no es válida' : '❌ ' + err.message, 'error');
    if (state.form === f) $('dc-foto-estado').textContent = 'No se ha subido la foto.';
  } finally {
    f.subiendo = false;
  }
}

/** Cambia solo el bloque de la foto, sin perder lo ya escrito en el formulario. */
function repintarFoto() {
  const caja = document.createElement('div');
  caja.innerHTML = campoFoto();
  $('dc-foto').closest('.form-group').replaceWith(caja.firstElementChild);
}

// ── Botones ─────────────────────────────────────────────
const buscarPersona = id => { const c = cuentas(actual(), state.datos.personas); return c.apuntados.find(p => p.id === id) || c.fuera.find(p => p.id === id); };

/** Atiende los botones `data-action="dc-…"`. */
export async function comiteAction(action, el) {
  const ev = actual();
  const id = el.dataset.id;
  switch (action) {
    case 'dc-recargar': return loadComite();
    case 'dc-aceptar': { const p = propuestas().find(x => x.id === id); if (p) alAceptar(p); return; }
    case 'dc-descartar': { const p = propuestas().find(x => x.id === id); if (p) formDescarte(p); return; }
    case 'dc-abrir': state.abierto = id; state.pestana = 'resumen'; state.historial = null; render(); window.scrollTo({ top: 0 }); return;
    case 'dc-volver': state.abierto = null; render(); return;
    case 'dc-pestana': state.pestana = el.dataset.p; render(); return;
    case 'dc-cerrar': cerrarFormulario(); return;
    case 'dc-guardar': return guardarFormulario();
    case 'dc-foto-elegir': $('dc-foto').click(); return;
    case 'dc-foto-quitar': state.form.recibo = ''; repintarFoto(); return;
    case 'dc-foto-ver':
      try { verImagen((await llamar('recibo.ver', { recibo: el.dataset.recibo })).url, 'Recibo'); } catch (err) { showToast('❌ ' + err.message, 'error'); }
      return;
    case 'dc-borrar': {
      const f = state.form;
      if (!f || !confirm('¿Borrar este apunte? Queda anotado en los cambios del evento.')) return;
      if (await enviar(`${f.tipo}.borrar`, { id: f.base.id }, '🗑️ Borrado')) cerrarFormulario();
      return;
    }
  }
  if (!ev) return;
  switch (action) {
    case 'dc-lider': return enviar('lider.poner', { ref: refActual(), lider: !soyLider(ev) }, soyLider(ev) ? 'Ya no eres líder' : '⭐ Eres líder del evento');
    case 'dc-precio': return enviar('precio.guardar', { ref: refActual(), precio: $('dc-precio').value }, '✓ Precio guardado');
    case 'dc-historial':
      try { state.historial = (await llamar('historial', { ref: refActual() })).historial; render(); } catch (err) { showToast('❌ ' + err.message, 'error'); }
      return;
    case 'dc-cobrar': return formCobro(buscarPersona(id), null, false);
    case 'dc-devolver': return formCobro(buscarPersona(id), null, true);
    case 'dc-cobro-editar': { const k = ev.cobros.find(x => x.id === id); if (k) formCobro(null, k, k.importe < 0); return; }
    case 'dc-aviso-quitar': return enviar('aviso.quitar', { ref: refActual(), clave: el.dataset.clave }, 'Aviso quitado');
    case 'dc-gasto-nuevo': return formGasto(null);
    case 'dc-gasto-editar': return formGasto(ev.gastos.find(x => x.id === id));
    case 'dc-tarea-nueva': return formTarea(null);
    case 'dc-tarea-editar': return formTarea(ev.tareas.find(x => x.id === id));
    case 'dc-tarea-check': {
      const t = ev.tareas.find(x => x.id === id);
      if (t) return enviar('tarea.guardar', { ref: refActual(), data: { ...t, estado: t.estado === 'hecha' ? 'pendiente' : 'hecha' } }, '✓ Guardado');
    }
  }
}
