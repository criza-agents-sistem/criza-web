// Fotos de los ensayos, en un almacenamiento privado de Vercel Blob.
// POST /api/foto { c, imagen }   → sube una foto JPEG (base64, ya achicada en el celular)
// GET  /api/foto?c=CODIGO&p=RUTA → la muestra al encargado de ese ensayo
// GET  /api/foto?p=RUTA con x-equipo-key → la muestra al equipo
import { put, get } from '@vercel/blob';
import { Readable } from 'node:stream';
import { sql, responder, leerCuerpo, CODIGO_RE, FOTO_RE, claveEquipoValida } from './_lib.js';

const MAX_BYTES = 3 * 1024 * 1024;

async function ensayoId(codigo) {
  if (!CODIGO_RE.test(codigo || '')) return null;
  const f = await sql()('SELECT id, activo FROM ensayos.ensayo WHERE codigo = $1', [codigo]);
  return f[0] || null;
}

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const b = leerCuerpo(req);
      const e = await ensayoId(String(b.c || ''));
      if (!e) return responder(res, 404, { error: 'No encontramos ese ensayo.' });
      if (!e.activo) return responder(res, 409, { error: 'Este ensayo ya está cerrado.' });
      const datos = Buffer.from(String(b.imagen || '').replace(/^data:image\/jpeg;base64,/, ''), 'base64');
      if (datos.length < 100 || datos.length > MAX_BYTES || datos[0] !== 0xff || datos[1] !== 0xd8) {
        return responder(res, 400, { error: 'La foto no es válida o es muy grande.' });
      }
      const hoy = new Date().toISOString().slice(0, 10);
      const r = await put(`ensayos/${e.id}/${hoy}.jpg`, datos, {
        access: 'private',
        contentType: 'image/jpeg',
        addRandomSuffix: true,
      });
      return responder(res, 200, { ok: true, foto: r.pathname });
    }

    if (req.method === 'GET') {
      const p = String(req.query.p || '');
      const m = FOTO_RE.exec(p);
      if (!m) return responder(res, 400, { error: 'Ruta inválida' });
      let permitido = false;
      if (req.query.c) {
        const e = await ensayoId(String(req.query.c));
        permitido = !!e && String(e.id) === m[1];
      } else {
        permitido = claveEquipoValida(req);
      }
      if (!permitido) return responder(res, 403, { error: 'Sin acceso' });

      const r = await get(p, { access: 'private' });
      if (!r || r.statusCode !== 200) return responder(res, 404, { error: 'No existe esa foto' });
      res.setHeader('Content-Type', r.blob.contentType || 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(200);
      Readable.fromWeb(r.stream).pipe(res);
      return;
    }

    res.setHeader('Allow', 'GET, POST');
    return responder(res, 405, { error: 'Método no permitido' });
  } catch (err) {
    console.error('api/foto', err);
    return responder(res, 500, { error: 'No se pudo procesar la foto. Probá de nuevo.' });
  }
}
