// Vista del equipo: crear ensayos, ver y exportar lo cargado. Pide la clave del
// equipo en el encabezado x-equipo-key.
// GET  /api/equipo            → lista de ensayos
// GET  /api/equipo?id=N       → un ensayo con galpones y todos los registros
// POST /api/equipo { accion: 'crear' | 'editar' | 'galpon' | 'cronograma', ... }
import { sql, responder, leerCuerpo, nuevoCodigo, claveEquipoValida, limpiarCronograma } from './_lib.js';

const t = (v, largo) => (v === null || v === undefined ? null : String(v).trim().slice(0, largo) || null);
const fecha = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);
const whatsapp = (v) => {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 8 && d.length <= 15 ? d : null;
};
const dias = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 90 ? n : 15;
};

async function detalle(id) {
  const s = sql();
  const e = (await s(
    `SELECT id, codigo, nombre, granja, producto, to_char(fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio,
            dias_seguimiento, aviso_whatsapp, notas, activo, creado_en
       FROM ensayos.ensayo WHERE id = $1`, [id]))[0];
  if (!e) return null;
  const [galpones, registros] = await Promise.all([
    s('SELECT id, nombre, tratamiento, orden, cronograma FROM ensayos.galpon WHERE ensayo_id = $1 ORDER BY orden, id', [id]),
    s(`SELECT id, galpon_id, tipo, to_char(fecha, 'YYYY-MM-DD') AS fecha, datos, autor, creado_en
         FROM ensayos.registro WHERE ensayo_id = $1 AND NOT borrado
        ORDER BY fecha, id`, [id]),
  ]);
  return { ensayo: e, galpones, registros };
}

export default async function handler(req, res) {
  if (!claveEquipoValida(req)) return responder(res, 401, { error: 'Clave incorrecta' });
  try {
    const s = sql();
    if (req.method === 'GET') {
      if (req.query.id) {
        const d = await detalle(Number(req.query.id));
        return d ? responder(res, 200, d) : responder(res, 404, { error: 'No existe ese ensayo' });
      }
      const ensayos = await s(
        `SELECT e.id, e.codigo, e.nombre, e.granja, e.producto,
                to_char(e.fecha_inicio, 'YYYY-MM-DD') AS fecha_inicio, e.activo, e.aviso_whatsapp,
                (SELECT count(*) FROM ensayos.galpon g WHERE g.ensayo_id = e.id)::int AS galpones,
                (SELECT count(*) FROM ensayos.registro r WHERE r.ensayo_id = e.id AND NOT r.borrado)::int AS registros,
                (SELECT to_char(max(r.fecha), 'YYYY-MM-DD') FROM ensayos.registro r
                  WHERE r.ensayo_id = e.id AND NOT r.borrado) AS ultima_carga,
                -- Avisos de vaciado sin un vaciado cargado después en ese galpón.
                (SELECT count(*) FROM ensayos.registro a
                  WHERE a.ensayo_id = e.id AND a.tipo = 'aviso_vaciado' AND NOT a.borrado
                    AND NOT EXISTS (SELECT 1 FROM ensayos.registro v
                                     WHERE v.galpon_id = a.galpon_id AND v.tipo = 'vaciado'
                                       AND NOT v.borrado AND v.id > a.id))::int AS avisos_pendientes
           FROM ensayos.ensayo e ORDER BY e.activo DESC, e.creado_en DESC`);
      return responder(res, 200, { ensayos });
    }

    if (req.method === 'POST') {
      const b = leerCuerpo(req);

      if (b.accion === 'crear') {
        const nombre = t(b.nombre, 120);
        if (!nombre) return responder(res, 400, { error: 'Falta el nombre del ensayo' });
        const galpones = (Array.isArray(b.galpones) ? b.galpones : [])
          .map((g, i) => ({ nombre: t(g.nombre, 60), tratamiento: g.tratamiento, orden: i }))
          .filter((g) => g.nombre && ['tratado', 'testigo'].includes(g.tratamiento))
          .slice(0, 30);
        if (!galpones.some((g) => g.tratamiento === 'tratado') || !galpones.some((g) => g.tratamiento === 'testigo')) {
          return responder(res, 400, { error: 'Hace falta al menos un galpón tratado y uno testigo' });
        }
        // Ensayo y galpones en una sola sentencia: se crean juntos o no se crea nada.
        const filas = await s(
          `WITH e AS (
             INSERT INTO ensayos.ensayo (codigo, nombre, granja, producto, fecha_inicio, dias_seguimiento, aviso_whatsapp, notas)
             VALUES ($1, $2, $3, coalesce($4, 'BACTAR-P'), $5, $6, $7, $8) RETURNING id
           ), g AS (
             INSERT INTO ensayos.galpon (ensayo_id, nombre, tratamiento, orden)
             SELECT e.id, x.nombre, x.tratamiento, x.orden
               FROM e, jsonb_to_recordset($9::jsonb) AS x(nombre text, tratamiento text, orden int)
           )
           SELECT id FROM e`,
          [nuevoCodigo(), nombre, t(b.granja, 120), t(b.producto, 60), fecha(b.fecha_inicio),
           dias(b.dias_seguimiento), whatsapp(b.aviso_whatsapp), t(b.notas, 2000), JSON.stringify(galpones)]);
        return responder(res, 200, await detalle(filas[0].id));
      }

      if (b.accion === 'editar') {
        const id = Number(b.id);
        const filas = await s(
          `UPDATE ensayos.ensayo SET
              nombre = coalesce($2, nombre), granja = $3, fecha_inicio = $4,
              dias_seguimiento = $5, aviso_whatsapp = $6, notas = $7, activo = $8
            WHERE id = $1 RETURNING id`,
          [id, t(b.nombre, 120), t(b.granja, 120), fecha(b.fecha_inicio), dias(b.dias_seguimiento),
           whatsapp(b.aviso_whatsapp), t(b.notas, 2000), b.activo !== false]);
        if (!filas.length) return responder(res, 404, { error: 'No existe ese ensayo' });
        return responder(res, 200, await detalle(id));
      }

      if (b.accion === 'galpon') {
        const id = Number(b.ensayo_id);
        const nombre = t(b.nombre, 60);
        if (!nombre || !['tratado', 'testigo'].includes(b.tratamiento)) {
          return responder(res, 400, { error: 'Falta el nombre o el tratamiento del galpón' });
        }
        const filas = await s(
          `INSERT INTO ensayos.galpon (ensayo_id, nombre, tratamiento, orden)
           SELECT id, $2, $3, (SELECT coalesce(max(orden), -1) + 1 FROM ensayos.galpon WHERE ensayo_id = $1)
             FROM ensayos.ensayo WHERE id = $1 RETURNING id`, [id, nombre, b.tratamiento]);
        if (!filas.length) return responder(res, 404, { error: 'No existe ese ensayo' });
        return responder(res, 200, await detalle(id));
      }

      if (b.accion === 'cronograma') {
        // Dosis y frecuencia de un galpón tratado. Sin dosis o sin frecuencia, se borra el cronograma.
        const crono = limpiarCronograma(b.cronograma);
        const filas = await s(
          `UPDATE ensayos.galpon SET cronograma = $2::jsonb
            WHERE id = $1 AND tratamiento = 'tratado' RETURNING ensayo_id`,
          [Number(b.galpon_id), crono ? JSON.stringify(crono) : null]);
        if (!filas.length) return responder(res, 404, { error: 'No existe ese galpón tratado' });
        return responder(res, 200, await detalle(filas[0].ensayo_id));
      }

      return responder(res, 400, { error: 'Acción desconocida' });
    }

    res.setHeader('Allow', 'GET, POST');
    return responder(res, 405, { error: 'Método no permitido' });
  } catch (err) {
    console.error('api/equipo', err);
    return responder(res, 500, { error: 'Error del servidor' });
  }
}
