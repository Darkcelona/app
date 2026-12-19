// Imagen de un plan: se elige de la galería, se reduce aquí (una foto del móvil pesa varios MB) y se sube ya ligera.
const MAX_LADO = 1400;          // píxeles del lado más largo
const MAX_BYTES = 1_400_000;    // lo que acepta el servidor es 1,5 MB
// Miniatura para las tarjetas (la columna mide 110 px; ×3 en pantallas densas = 330): lado corto 400 px, lado largo como mucho 900.
// Pesa ~5 veces menos que la imagen completa (medido: 82 % menos), que solo se descarga al abrirla en grande.
const MINI_CORTO = 400, MINI_LARGO = 900, MINI_CALIDAD = 0.72;

async function abrir(archivo) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(archivo); } catch { /* se prueba con <img> */ }
  }
  const url = URL.createObjectURL(archivo);
  try {
    return await new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('imagen')); im.src = url; });
  } finally { URL.revokeObjectURL(url); }
}

function aJpeg(origen, lado, calidad, corto = Infinity) {
  const ancho = origen.width, alto = origen.height;
  const escala = Math.min(1, lado / Math.max(ancho, alto), corto / Math.min(ancho, alto));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(ancho * escala));
  c.height = Math.max(1, Math.round(alto * escala));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';                                  // los PNG con transparencia se ven sobre blanco
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(origen, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', calidad));
}

async function completa(origen) {
  let blob = await aJpeg(origen, MAX_LADO, 0.82);
  if (blob && blob.size > MAX_BYTES) blob = await aJpeg(origen, 1000, 0.65);
  if (!blob || blob.size > MAX_BYTES) throw new Error('imagen');
  return blob;
}

async function leer(archivo) {
  if (!archivo || !/^image\//.test(archivo.type || 'image/')) throw new Error('imagen');
  return await abrir(archivo);
}

/** Devuelve un JPEG reducido, o lanza un error si el archivo no es una imagen que se pueda leer. */
export async function reducirImagen(archivo) {
  const origen = await leer(archivo);
  try { return await completa(origen); } finally { if (origen.close) origen.close(); }
}

/** La imagen reducida y su miniatura para las tarjetas (la miniatura es null si no se pudo hacer: no es imprescindible). */
export async function reducirConMiniatura(archivo) {
  const origen = await leer(archivo);
  try {
    const imagen = await completa(origen);
    const mini = await aJpeg(origen, MINI_LARGO, MINI_CALIDAD, MINI_CORTO).catch(() => null);
    return { imagen, mini: mini && mini.size < imagen.size ? mini : null };
  } finally { if (origen.close) origen.close(); }
}

// Las imágenes subidas a nuestro almacén tienen al lado su miniatura: <uuid>.jpg → <uuid>-m.jpg
const DE_ALMACEN = /^(https:\/\/[^/]+\/storage\/v1\/object\/public\/imagenes\/\d{4}-\d{2}\/[0-9a-f-]{36})\.(jpg|webp)$/;

/** Dirección de la miniatura de una imagen, o la misma dirección si no es del almacén (YouTube, enlaces de fuera…). */
export function miniaturaDe(url) {
  const m = DE_ALMACEN.exec(String(url || ''));
  return m ? `${m[1]}-m.jpg` : url;
}

/** Contenido del archivo en base64 (sin el prefijo data:). */
export function aBase64(blob) {
  return new Promise((ok, mal) => {
    const lector = new FileReader();
    lector.onload = () => ok(String(lector.result).split(',')[1] || '');
    lector.onerror = () => mal(lector.error);
    lector.readAsDataURL(blob);
  });
}
