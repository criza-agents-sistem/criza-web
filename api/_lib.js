// Utilidades compartidas por las funciones del seguimiento de ensayos.
// Los archivos de /api que empiezan con "_" no se publican como funciones.
import { neon } from '@neondatabase/serverless';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';

let _sql;
export function sql() {
  if (!_sql) {
    if (!process.env.ENSAYOS_DATABASE_URL) throw new Error('Falta ENSAYOS_DATABASE_URL');
    _sql = neon(process.env.ENSAYOS_DATABASE_URL);
  }
  return _sql;
}

export function responder(res, status, cuerpo) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.status(status).json(cuerpo);
}

export function leerCuerpo(req) {
  const b = req.body;
  if (b && typeof b === 'object') return b;
  if (typeof b === 'string' && b) {
    try { return JSON.parse(b); } catch { return {}; }
  }
  return {};
}

export const CODIGO_RE = /^[a-z0-9]{8,32}$/;

export function nuevoCodigo() {
  const alfabeto = 'abcdefghijkmnpqrstuvwxyz23456789'; // sin 0/o/1/l para dictarlo sin errores
  const bytes = randomBytes(10);
  let s = '';
  for (const b of bytes) s += alfabeto[b % alfabeto.length];
  return s;
}

export function claveEquipoValida(req) {
  const esperada = process.env.EQUIPO_KEY || '';
  const recibida = String(req.headers['x-equipo-key'] || '');
  if (!esperada || !recibida) return false;
  // Comparar hashes de igual largo para no filtrar el largo ni el contenido por tiempo.
  const a = createHash('sha256').update(esperada).digest();
  const b = createHash('sha256').update(recibida).digest();
  return timingSafeEqual(a, b);
}

// ---- Validación de lo que carga el encargado ----------------------------

export const TIPOS = ['recorrida', 'aplicacion', 'agua', 'vaciado', 'sanidad', 'nota'];

const num = (min, max) => (v) => {
  if (v === null || v === undefined || v === '') return undefined;
  const n = Number(String(v).replace(',', '.'));
  if (!Number.isFinite(n) || n < min || n > max) throw new Error('fuera de rango');
  return Math.round(n * 100) / 100;
};
const entero = (min, max) => (v) => {
  const n = num(min, max)(v);
  return n === undefined ? undefined : Math.round(n);
};
const texto = (largo) => (v) => {
  if (v === null || v === undefined) return undefined;
  const s = String(v).trim().slice(0, largo);
  return s || undefined;
};
const opcion = (...valores) => (v) => {
  if (v === null || v === undefined || v === '') return undefined;
  if (!valores.includes(v)) throw new Error('opción inválida');
  return v;
};
// Fotos: rutas dentro del almacenamiento privado, subidas antes por /api/foto.
export const FOTO_RE = /^ensayos\/(\d+)\/[A-Za-z0-9._-]{1,120}\.jpg$/;
const fotos = (v) => {
  if (v === null || v === undefined) return undefined;
  if (!Array.isArray(v)) throw new Error('fotos inválidas');
  const lista = v.filter((x) => typeof x === 'string' && FOTO_RE.test(x)).slice(0, 8);
  if (lista.length !== Math.min(v.length, 8)) throw new Error('fotos inválidas');
  return lista.length ? lista : undefined;
};
const siNo = (v) => (v === true || v === 'si' ? true : v === false || v === 'no' ? false : undefined);

// Campos permitidos por tipo de registro. Lo que no está acá se descarta.
const CAMPOS = {
  recorrida: {
    nh3_ppm: num(0, 500),
    olor: entero(1, 3),          // +, ++, +++
    costra: opcion('baja', 'media', 'alta'),
    moscas: entero(0, 3),        // 0 = no hay
    larvas: siNo,
    nota: texto(1000),
  },
  aplicacion: {
    litros_producto: num(0, 10000),
    litros_agua: num(0, 1000000), // agua usada para aplicar, aparte del consumo
    nota: texto(1000),
  },
  agua: {
    litros: num(0, 10000000),
    lectura_medidor: num(0, 1e12),
    nota: texto(1000),
  },
  vaciado: {
    vaciado: opcion('completo', 'parcial'),
    tiempo_descarga_h: num(0, 1000),
    tiempo_limpieza_h: num(0, 1000),
    floculos: siNo,
    barro_cm: num(0, 1000),
    nota: texto(1000),
  },
  sanidad: {
    muertos: entero(0, 100000),
    tratamientos: texto(1000),
    peso_promedio_kg: num(0, 500),
    nota: texto(1000),
  },
  nota: {
    texto: texto(2000),
  },
};

export function limpiarRegistro(r) {
  if (!r || typeof r !== 'object') throw new Error('registro vacío');
  if (!TIPOS.includes(r.tipo)) throw new Error('tipo inválido');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.fecha || ''))) throw new Error('fecha inválida');
  const campos = { ...CAMPOS[r.tipo], fotos };
  const datos = {};
  for (const [clave, validar] of Object.entries(campos)) {
    let v;
    try { v = validar(r.datos ? r.datos[clave] : undefined); }
    catch (e) { throw new Error(`${clave}: ${e.message}`); }
    if (v !== undefined) datos[clave] = v;
  }
  if (Object.keys(datos).length === 0) throw new Error('no hay datos para guardar');
  const galpon_id = r.galpon_id === null || r.galpon_id === undefined || r.galpon_id === ''
    ? null : Number(r.galpon_id);
  if (galpon_id !== null && !Number.isInteger(galpon_id)) throw new Error('galpón inválido');
  if (galpon_id === null && r.tipo !== 'nota') throw new Error('falta el galpón');
  const client_id = texto(64)(r.client_id) || null;
  const autor = texto(80)(r.autor) || null;
  return { tipo: r.tipo, fecha: r.fecha, galpon_id, datos, client_id, autor };
}
