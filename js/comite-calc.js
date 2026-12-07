// Las cuentas de un Evento Darkcelona. Sin pantalla ni red, para poder probarlas (tools/test-comite.js).
// El dinero se suma en céntimos para que no aparezcan restos como 0,0000001 €.

export const normNombre = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z]/g, '').toLowerCase();
export const cent = n => Math.round(Number(n || 0) * 100);

const NO_PERSONA = /(ap[uú]ntate|formulario|cerrad|pendiente|sold ?out|aforo|reserva|m[aá]ximo|lista|plazas|completa)/i;
// "+2" son dos acompañantes; "+22:30" o "+22h" es una hora, no gente
const MAS_N = /\+\s*(\d{1,2})(?!\d|[:.,]\d|\s?h(?:rs?)?\b)/gi;
const QUITAR_MAS = /\+\s*\d*(?:[:.]\d+)?(?:\s?h(?:rs?)?\b)?/gi;

/** En algunos planes la lista de espera está escrita a mano dentro de los apuntados: de ahí para abajo no deben nada. */
export function sinEspera(asistentes) {
  const lineas = String(asistentes || '').split('\n');
  const i = lineas.findIndex(l => /^\W*(lista\s+de\s+espera|en\s+espera|llista\s+d'espera)/i.test(l.trim()));
  return (i < 0 ? lineas : lineas.slice(0, i)).join('\n');
}

/** Líneas de asistentes → personas con sus cuotas ("Pepe + 2" = 3 cuotas a nombre de Pepe). */
export function participantes(asistentes, personas = []) {
  const porNombre = new Map();
  for (const p of personas) for (const n of [p.nombre, ...(p.alias || [])]) { const k = normNombre(n); if (k && !porNombre.has(k)) porNombre.set(k, p); }
  const out = new Map();
  for (const raw of sinEspera(asistentes).split(/[\n,]/)) {
    const linea = raw.trim().replace(/^\d+\s*[.)\-]\s*/, '').trim();
    if (!linea || linea.endsWith(':') || !/[a-zA-ZÀ-ɏ]/.test(linea)) continue;
    const nombre = linea.replace(/\([^)]*\)?/g, '').replace(QUITAR_MAS, '').replace(/[?¿!¡]/g, '').trim();
    if (!nombre || nombre.length > 45 || NO_PERSONA.test(nombre)) continue;
    let extra = 0;
    for (const m of linea.matchAll(MAS_N)) extra += Number(m[1]);
    const persona = porNombre.get(normNombre(nombre));
    const clave = normNombre(nombre);
    const id = persona ? persona.id : clave;
    const ya = out.get(id);
    if (ya) { ya.cuotas += 1 + extra; ya.veces += 1; ya.claves.add(clave); continue; }
    out.set(id, { id, usuarioId: persona ? persona.id : null, clave, claves: new Set([clave]), nombre: persona ? persona.nombre : nombre, cuotas: 1 + extra, veces: 1 });
  }
  return [...out.values()];
}

/** Todo lo que se enseña de un evento: quién debe qué, quién se ha quitado y los totales. */
export function cuentas(ev, personas = []) {
  const precio = ev.precio === null || ev.precio === undefined ? null : cent(ev.precio);
  const porId = new Map(personas.map(p => [p.id, [p.nombre, ...(p.alias || [])].map(normNombre)]));
  const libres = new Set(ev.cobros || []);
  const suyos = p => [...libres].filter(c => (p.usuarioId && c.usuarioId === p.usuarioId) || p.claves.has(c.clave) || (porId.get(c.usuarioId) || []).some(k => p.claves.has(k)));

  const apuntados = participantes(ev.asistentes, personas).map(p => {
    const cobros = suyos(p);
    cobros.forEach(c => libres.delete(c));
    const pagado = cobros.reduce((s, c) => s + cent(c.importe), 0);
    const debe = precio === null ? 0 : precio * p.cuotas;
    let estado = 'sin-precio';
    if (precio !== null) estado = pagado === debe ? 'pagado' : pagado > debe ? 'sobra' : pagado > 0 ? 'parcial' : 'pendiente';
    return { ...p, cobros, pagado, debe, estado, falta: Math.max(0, debe - pagado), sobra: precio === null ? 0 : Math.max(0, pagado - debe) };
  });

  // Han pagado (o tienen apuntes) pero ya no están en la lista
  const fuera = new Map();
  for (const c of libres) {
    const k = c.usuarioId || c.clave;
    const f = fuera.get(k) || { id: k, usuarioId: c.usuarioId || null, clave: c.clave, nombre: c.nombre, cobros: [], pagado: 0 };
    f.cobros.push(c); f.pagado += cent(c.importe);
    fuera.set(k, f);
  }
  // Se quitaron sin haber pagado nada: solo un aviso
  const presentes = new Set(apuntados.flatMap(p => [...p.claves, ...(porId.get(p.usuarioId) || [])]));
  const conCobros = new Set((ev.cobros || []).flatMap(c => [c.clave, ...(porId.get(c.usuarioId) || [])]));
  const avisos = Object.entries(ev.vistos || {}).filter(([k]) => !presentes.has(k) && !conCobros.has(k)).map(([clave, nombre]) => ({ clave, nombre }));

  const suma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);
  const cobros = ev.cobros || [], gastos = ev.gastos || [], tareas = ev.tareas || [];
  const recaudado = suma(cobros, c => cent(c.importe));
  const esperado = suma(apuntados, p => p.debe);
  const pendiente = suma(apuntados, p => p.falta);
  const gastado = suma(gastos, g => cent(g.importe));
  const devolver = suma(apuntados, p => p.sobra) + suma([...fuera.values()], f => Math.max(0, f.pagado));

  const porCobrador = new Map();
  for (const c of cobros) { const k = c.cobrador || 'Sin indicar'; porCobrador.set(k, (porCobrador.get(k) || 0) + cent(c.importe)); }

  return {
    precio, apuntados, fuera: [...fuera.values()].filter(f => f.pagado !== 0), avisos,
    cuotas: suma(apuntados, p => p.cuotas),
    recaudado, esperado, pendiente, devolver, gastado,
    gastosPendientes: suma(gastos.filter(g => g.estado !== 'pagado'), g => cent(g.importe)),
    disponible: recaudado - gastado,
    progreso: esperado ? Math.max(0, Math.min(1, (esperado - pendiente) / esperado)) : 0,
    sinFoto: gastos.filter(g => !g.recibo).length,
    sinLink: gastos.filter(g => !g.link).length,
    tareasPendientes: tareas.filter(t => t.estado !== 'hecha').length,
    porCobrador: [...porCobrador].sort((a, b) => b[1] - a[1]),
  };
}

/** Céntimos → "1.234,50 €" */
export function euros(c) {
  const n = Math.abs(c), [ent, dec] = [Math.floor(n / 100), n % 100];
  return (c < 0 ? '−' : '') + String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (dec ? ',' + String(dec).padStart(2, '0') : '') + ' €';
}
