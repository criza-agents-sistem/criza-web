// Fotos y notas de voz de los ensayos, en un almacenamiento privado de Vercel Blob.
// POST /api/archivo { c, imagen }          → sube una foto JPEG (base64, ya achicada en el celular)
// POST /api/archivo { c, audio, tipo }     → sube una nota de voz (base64; audio/webm, audio/mp4 u audio/ogg)
// GET  /api/archivo?c=CODIGO&p=RUTA        → la entrega al encargado de ese ensayo
// GET  /api/archivo?p=RUTA con x-equipo-key → la entrega al equipo
import { put, get } from '@vercel/blob';
import { Readable } from 'node:stream';
import { sql, responder, leerCuerpo, CODIGO_RE, ARCHIVO_RE, claveEquipoValida } from './_lib.js';

const MAX_BYTES = 3 * 1024 * 1024;

const AUDIO = {
  'audio/webm': { ext: 'webm', ok: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  'audio/mp4': { ext: 'm4a', ok: (b) => b.toString('latin1', 4, 8) === 'ftyp' },
  'audio/ogg': { ext: 'ogg', ok: (b) => b.toString('latin1', 0, 4) === 'OggS' },
};
const TIPO_POR_EXT = { jpg: 'image/jpeg', webm: 'audio/webm', m4a: 'audio/mp4', ogg: 'audio/ogg' };

async function ensayoPorCodigo(codigo) {
  if (!CODIGO_RE.test(codigo || '')) return null;
  const f = await sql()('SELECT id, activo FROM ensayos.ensayo WHERE codigo = $1', [codigo]);
  return f[0] || null;
}

const base64 = (s) => Buffer.from(String(s || '').replace(/^data:[^,]*,/, ''), 'base64');

export default async function handler(req, res) {
  try {
    if (req.method === 'POST') {
      const b = leerCuerpo(req);
      const e = await ensayoPorCodigo(String(b.c || ''));
      if (!e) return responder(res, 404, { error: 'No encontramos ese ensayo.' });
      if (!e.activo) return responder(res, 409, { error: 'Este ensayo ya está cerrado.' });

      let datos, ext, contentType;
      if (b.imagen) {
        datos = base64(b.imagen); ext = 'jpg'; contentType = 'image/jpeg';
        if (datos[0] !== 0xff || datos[1] !== 0xd8) return responder(res, 400, { error: 'La foto no es válida.' });
      } else if (b.audio) {
        const tipo = String(b.tipo || '').split(';')[0].trim();
        const a = AUDIO[tipo];
        datos = base64(b.audio);
        if (!a || datos.length < 8 || !a.ok(datos)) return responder(res, 400, { error: 'La nota de voz no es válida.' });
        ext = a.ext; contentType = tipo;
      } else {
        return responder(res, 400, { error: 'No hay archivo.' });
      }
      if (datos.length < 100 || datos.length > MAX_BYTES) {
        return responder(res, 400, { error: 'El archivo es muy grande o está vacío.' });
      }
      const hoy = new Date().toISOString().slice(0, 10);
      const r = await put(`ensayos/${e.id}/${hoy}.${ext}`, datos, {
        access: 'private',
        contentType,
        addRandomSuffix: true,
      });
      return responder(res, 200, { ok: true, ruta: r.pathname });
    }

    if (req.method === 'GET') {
      const p = String(req.query.p || '');
      const m = ARCHIVO_RE.exec(p);
      if (!m) return responder(res, 400, { error: 'Ruta inválida' });
      let permitido = false;
      if (req.query.c) {
        const e = await ensayoPorCodigo(String(req.query.c));
        permitido = !!e && String(e.id) === m[1];
      } else {
        permitido = claveEquipoValida(req);
      }
      if (!permitido) return responder(res, 403, { error: 'Sin acceso' });

      const r = await get(p, { access: 'private' });
      if (!r || r.statusCode !== 200) return responder(res, 404, { error: 'No existe ese archivo' });
      res.setHeader('Content-Type', r.blob.contentType || TIPO_POR_EXT[m[2]]);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.status(200);
      Readable.fromWeb(r.stream).pipe(res);
      return;
    }

    res.setHeader('Allow', 'GET, POST');
    return responder(res, 405, { error: 'Método no permitido' });
  } catch (err) {
    console.error('api/archivo', err);
    return responder(res, 500, { error: 'No se pudo procesar el archivo. Probá de nuevo.' });
  }
}
