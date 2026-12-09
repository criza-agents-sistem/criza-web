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

export const TIPOS = ['recorrida', 'aplicacion', 'agua', 'aviso_vaciado', 'vaciado', 'sanidad', 'muestra', 'nota'];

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
const varias = (...valores) => (v) => {
  if (v === null || v === undefined) return undefined;
  if (!Array.isArray(v) || v.some((x) => !valores.includes(x))) throw new Error('opción inválida');
  const l = [...new Set(v)];
  return l.length ? l : undefined;
};
const fecha = (v) => {
  if (v === null || v === undefined || v === '') return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v))) throw new Error('fecha inválida');
  return v;
};
const siNo = (v) => (v === true || v === 'si' ? true : v === false || v === 'no' ? false : undefined);

// Fotos y notas de voz: rutas dentro del almacenamiento privado, subidas antes por /api/archivo.
export const ARCHIVO_RE = /^ensayos\/(\d+)\/[A-Za-z0-9._-]{1,120}\.(jpg|webm|m4a|ogg)$/;
const archivos = (ext, max) => (v) => {
  if (v === null || v === undefined) return undefined;
  if (!Array.isArray(v)) throw new Error('archivos inválidos');
  const lista = v.filter((x) => typeof x === 'string' && ARCHIVO_RE.test(x) && ext.test(x)).slice(0, max);
  if (lista.length !== Math.min(v.length, max)) throw new Error('archivos inválidos');
  return lista.length ? lista : undefined;
};
const COMUNES = {
  fotos: archivos(/\.jpg$/, 8),
  audios: archivos(/\.(webm|m4a|ogg)$/, 4),
  nota: texto(1000),
};

const TIEMPOS = ['menos_1h', '1_2h', '2_4h', 'mas_4h'];
const BARRO = ['nada', 'menos_5', '5_15', '15_30', 'mas_30'];

// Campos permitidos por tipo de registro. Lo que no está acá se descarta.
const CAMPOS = {
  recorrida: {
    nh3_ppm: num(0, 500),
    olor: entero(0, 3),          // 0 sin olor, 1 leve, 2 molesto, 3 fuerte
    costra: opcion('baja', 'media', 'alta'),
    moscas: entero(0, 3),        // 0 = no hay
    larvas: siNo,
    // Cambios de manejo en el galpón desde la última recorrida ('nada' va solo).
    cambios: (v) => {
      const l = varias('nada', 'agua', 'alimento', 'lavado', 'medicacion', 'ventilacion', 'animales', 'otro')(v);
      if (l && l.includes('nada') && l.length > 1) throw new Error('opción inválida');
      return l;
    },
  },
  aplicacion: {
    litros_producto: num(0, 10000),
    litros_agua: num(0, 1000000), // agua usada para aplicar, aparte del consumo
    segun_cronograma: siNo,
  },
  agua: {
    litros: num(0, 10000000),
    lectura_medidor: num(0, 1e12),
    unidad_medidor: opcion('m3', 'litros'),
  },
  aviso_vaciado: {
    fecha_prevista: fecha,
    hora: texto(20),
  },
  vaciado: {
    vaciado: opcion('completo', 'parcial'),
    tiempo_descarga: opcion(...TIEMPOS),
    tiempo_limpieza: opcion(...TIEMPOS),
    obstrucciones: siNo,
    floculos: siNo,
    barro: opcion(...BARRO),
  },
  sanidad: {
    muertos: entero(0, 100000),
    problemas: varias('respiratorio', 'digestivo', 'cojeras', 'otro'),
    tratamientos: texto(1000),
    peso_promedio_kg: num(0, 500),
  },
  muestra: {
    momento: opcion('inicio', 'vaciado', 'final', 'otro'),
  },
  nota: {
    texto: texto(2000),
  },
};

export function limpiarRegistro(r) {
  if (!r || typeof r !== 'object') throw new Error('registro vacío');
  if (!TIPOS.includes(r.tipo)) throw new Error('tipo inválido');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(r.fecha || ''))) throw new Error('fecha inválida');
  const campos = { ...CAMPOS[r.tipo], ...COMUNES };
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

// Cronograma de aplicación de un galpón tratado (lo carga el equipo).
export function limpiarCronograma(c) {
  if (!c || typeof c !== 'object') return null;
  const out = {
    litros_producto: num(0, 10000)(c.litros_producto),
    litros_agua: num(0, 1000000)(c.litros_agua),
    cada_dias: entero(1, 90)(c.cada_dias),
    desde: fecha(c.desde),
  };
  if (out.litros_producto === undefined || !out.cada_dias) return null;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}
