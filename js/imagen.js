// Imagen de un plan: se elige de la galería, se reduce aquí (una foto del móvil pesa varios MB) y se sube ya ligera.
const MAX_LADO = 1400;          // píxeles del lado más largo
const MAX_BYTES = 1_400_000;    // lo que acepta el servidor es 1,5 MB

async function abrir(archivo) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(archivo); } catch { /* se prueba con <img> */ }
  }
  const url = URL.createObjectURL(archivo);
  try {
    return await new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => mal(new Error('imagen')); im.src = url; });
  } finally { URL.revokeObjectURL(url); }
}

function aJpeg(origen, lado, calidad) {
  const ancho = origen.width, alto = origen.height;
  const escala = Math.min(1, lado / Math.max(ancho, alto));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(ancho * escala));
  c.height = Math.max(1, Math.round(alto * escala));
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';                                  // los PNG con transparencia se ven sobre blanco
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(origen, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', calidad));
}

/** Devuelve un JPEG reducido, o lanza un error si el archivo no es una imagen que se pueda leer. */
export async function reducirImagen(archivo) {
  if (!archivo || !/^image\//.test(archivo.type || 'image/')) throw new Error('imagen');
  const origen = await abrir(archivo);
  let blob = await aJpeg(origen, MAX_LADO, 0.82);
  if (blob && blob.size > MAX_BYTES) blob = await aJpeg(origen, 1000, 0.65);
  if (origen.close) origen.close();
  if (!blob || blob.size > MAX_BYTES) throw new Error('imagen');
  return blob;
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
