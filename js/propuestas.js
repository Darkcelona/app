// Propuestas de "Eventos Darkcelona": quien no es del comité propone la idea y ve en qué ha quedado.
// Las resuelve el comité desde su sección (comite.js). Necesita conexión.
import { escHtml } from './utils.js';
import { comiteCall, AuthError } from './api.js';
import { $, showToast } from './ui.js';
import { t } from './i18n.js';

const ESTADOS = { pendiente: ['⏳', () => t('Pendiente'), 'falta'], aceptada: ['🤘', () => t('Aceptada'), 'ok'], descartada: ['✖', () => t('Descartada'), 'devolver'] };
let mias = null;
let nuevoId = '';
let enviando = false;
let alPerderAcceso = () => {};

export function initPropuestas(opciones) {
  alPerderAcceso = opciones.alPerderAcceso;
  $('prop-form').addEventListener('submit', e => { e.preventDefault(); enviarPropuesta(); });
  $('prop-overlay').addEventListener('click', e => { if (e.target === e.currentTarget) cerrarPropuestas(); });
}

export function cerrarPropuestas() {
  $('prop-overlay')?.classList.remove('open');
}

function pintar() {
  $('prop-mias').innerHTML = !mias?.length ? '' : `
    <div class="section-title">${t('Tus propuestas')}</div>
    ${mias.map(p => {
      const [icono, nombre, clase] = ESTADOS[p.estado] || ESTADOS.pendiente;
      return `<div class="dc-persona"><div class="dc-fila"><div class="dc-main">${escHtml(p.idea)}</div><span class="dc-chip ${clase}">${icono} ${nombre()}</span></div>
        ${p.motivo ? `<div class="dc-apunte"><span>${t('Motivo')}: ${escHtml(p.motivo)}</span></div>` : ''}</div>`;
    }).join('')}`;
}

function fallo(err) {
  if (err instanceof AuthError) return alPerderAcceso();
  showToast(err instanceof TypeError || !navigator.onLine ? t('Sin conexión: inténtalo cuando vuelvas a tener red') : '❌ ' + err.message, 'error');
}

export async function abrirPropuestas() {
  $('prop-form').reset();
  nuevoId = crypto.randomUUID();
  mias = null;
  pintar();
  $('prop-overlay').classList.add('open');
  try { mias = (await comiteCall('propuesta.mias')).propuestas; pintar(); } catch (err) { fallo(err); }
}

export async function enviarPropuesta() {
  if (enviando) return;
  const data = { id: nuevoId, ...Object.fromEntries(new FormData($('prop-form'))) };
  if (!data.idea.trim()) { showToast(t('Cuenta tu idea'), 'error'); return; }
  enviando = true;
  try {
    mias = (await comiteCall('propuesta.crear', { data })).propuestas;
    $('prop-form').reset();
    nuevoId = crypto.randomUUID();
    pintar();
    showToast(t('💡 Propuesta enviada al comité'));
  } catch (err) {
    fallo(err);
  } finally {
    enviando = false;
  }
}
