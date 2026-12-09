// Página del encargado: lee el ensayo por su código y guarda registros.
// GET  /api/ensayo?c=CODIGO
// POST /api/ensayo  { c, registros: [...] }   o   { c, borrar: id }
import { sql, responder, leerCuerpo, CODIGO_RE, limpiarRegistro } from './_lib.js';

async function ensayoPorCodigo(codigo) {
  if (!CODIGO_RE.test(codigo || '')) return null;
  const filas = await sql()(
    `SELECT id, nombre, granja, producto, fecha_inicio, dias_seguimiento, aviso_whatsapp, activo
       FROM ensayos.ensayo WHERE codigo = $1`, [codigo]);
  return filas[0] || null;
}

async function estado(e) {
  const s = sql();
  const [galpones, registros, ultimos] = await Promise.all([
    s(`SELECT id, nombre, tratamiento, cronograma FROM ensayos.galpon
        WHERE ensayo_id = $1 ORDER BY orden, id`, [e.id]),
    s(`SELECT id, galpon_id, tipo, to_char(fecha, 'YYYY-MM-DD') AS fecha, datos, autor, client_id
         FROM ensayos.registro
        WHERE ensayo_id = $1 AND NOT borrado
        ORDER BY fecha DESC, id DESC LIMIT 40`, [e.id]),
    // Lo último de cada galpón: estado de la recorrida y fecha de la última aplicación.
    s(`SELECT DISTINCT ON (galpon_id, tipo) galpon_id, tipo, to_char(fecha, 'YYYY-MM-DD') AS fecha, datos
         FROM ensayos.registro
        WHERE ensayo_id = $1 AND NOT borrado AND galpon_id IS NOT NULL
          AND tipo IN ('recorrida', 'aplicacion', 'vaciado', 'aviso_vaciado')
        ORDER BY galpon_id, tipo, fecha DESC, id DESC`, [e.id]),
  ]);
  const ult = await s(
    `SELECT to_char(max(fecha), 'YYYY-MM-DD') AS f FROM ensayos.registro
      WHERE ensayo_id = $1 AND tipo = 'recorrida' AND NOT borrado`, [e.id]);
  const { id, ...publico } = e;
  return {
    ensayo: {
      ...publico,
      fecha_inicio: e.fecha_inicio ? new Date(e.fecha_inicio).toISOString().slice(0, 10) : null,
    },
    galpones,
    registros,
    ultimos,
    ultima_recorrida: ult[0]?.f || null,
  };
}

export default async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const e = await ensayoPorCodigo(String(req.query.c || ''));
      if (!e) return responder(res, 404, { error: 'No encontramos ese ensayo. Revisá el link.' });
      return responder(res, 200, await estado(e));
    }

    if (req.method === 'POST') {
      const cuerpo = leerCuerpo(req);
      const e = await ensayoPorCodigo(String(cuerpo.c || ''));
      if (!e) return responder(res, 404, { error: 'No encontramos ese ensayo. Revisá el link.' });
      if (!e.activo) return responder(res, 409, { error: 'Este ensayo ya está cerrado.' });

      if (cuerpo.borrar !== undefined) {
        // Solo borra quien cargó: el celular manda el client_id que generó al cargar.
        const filas = await sql()(
          `UPDATE ensayos.registro SET borrado = true
            WHERE id = $1 AND ensayo_id = $2 AND client_id = $3 RETURNING id`,
          [Number(cuerpo.borrar), e.id, String(cuerpo.client_id || '')]);
        if (!filas.length) return responder(res, 403, { error: 'Solo puede borrar quien lo cargó, desde su celular.' });
        return responder(res, 200, { ok: true });
      }

      const lista = Array.isArray(cuerpo.registros) ? cuerpo.registros.slice(0, 50) : [];
      if (!lista.length) return responder(res, 400, { error: 'No hay registros para guardar.' });

      let limpios;
      try { limpios = lista.map(limpiarRegistro); }
      catch (err) { return responder(res, 400, { error: `Dato inválido (${err.message}).` }); }

      const prefijo = `ensayos/${e.id}/`;
      if (limpios.some((r) => [...(r.datos.fotos || []), ...(r.datos.audios || [])].some((f) => !f.startsWith(prefijo)))) {
        return responder(res, 400, { error: 'Hay un archivo que no es de este ensayo.' });
      }

      const galpones = new Set((await sql()(
        'SELECT id FROM ensayos.galpon WHERE ensayo_id = $1', [e.id])).map((g) => g.id));
      if (limpios.some((r) => r.galpon_id !== null && !galpones.has(r.galpon_id))) {
        return responder(res, 400, { error: 'Ese galpón no es de este ensayo.' });
      }

      // Un solo INSERT: o entran todos o ninguno. client_id repetido = reintento, se ignora.
      const insertados = await sql()(
        `INSERT INTO ensayos.registro (ensayo_id, galpon_id, tipo, fecha, datos, autor, client_id)
         SELECT $1, x.galpon_id, x.tipo, x.fecha, x.datos, x.autor, x.client_id
           FROM jsonb_to_recordset($2::jsonb)
                AS x(galpon_id int, tipo text, fecha date, datos jsonb, autor text, client_id text)
         ON CONFLICT (client_id) DO NOTHING
         RETURNING id`, [e.id, JSON.stringify(limpios)]);
      return responder(res, 200, { ok: true, guardados: insertados.length, ...(await estado(e)) });
    }

    res.setHeader('Allow', 'GET, POST');
    return responder(res, 405, { error: 'Método no permitido' });
  } catch (err) {
    console.error('api/ensayo', err);
    return responder(res, 500, { error: 'No se pudo guardar ahora. Probá de nuevo en un rato.' });
  }
}
