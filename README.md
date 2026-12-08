# criza-web

Sitio institucional público de **CRIZA** — `criza.bio`.

Independiente del repo del sistema de agentes (`criza-agents-sistem/criza`): otra
audiencia, otro deploy, sin autenticación. Ver el motivo de aislamiento entre piezas
en el `CLAUDE.md` de ese repo.

## Estado

Versión preliminar / fase 1. Una sola página (`index.html`), sin build.

Pendiente:

- Logotipo definitivo (hoy hay un wordmark de texto como placeholder).
- Tipografía de etiquetas: **Nashville** (embeber el archivo de la diseñadora; hoy cae
  a un mono de reemplazo). Títulos = DM Serif Display · cuerpo = Quicksand (Google Fonts).
- Fotos del equipo y números de contacto directo.
- Dominio `criza.bio` (a comprar y apuntar a Vercel).

## Stack

HTML estático, sin dependencias ni build. Tipografías desde Google Fonts.
Tema claro/oscuro con `prefers-color-scheme` + toggle manual (persistido en `localStorage`).

## Deploy

Vercel, importando este repo. Framework preset: **Other**. Sin build command,
output directory = raíz. Cada push a `main` publica.

## Desarrollo local

Abrir `index.html` en el navegador, o servir la carpeta:

```
npx serve .
```

## Seguimiento de ensayos en granja (`/ensayo`)

Herramienta para que el encargado de una granja cargue el seguimiento de un ensayo
(BACTAR-P u otro) desde el celular, y para que el equipo lo vea y lo exporte.

- `/ensayo/<código>`: pantalla del encargado. El código va en el link, uno por ensayo.
  Recorrida (amoníaco, olor, costra, moscas, larvas, por galpón), aplicación, agua,
  vaciado y limpieza de fosas, sanidad y mortandad, notas y fotos. Si no hay señal,
  lo cargado queda en el celular y se envía solo cuando vuelve la conexión.
- `/ensayo/equipo/`: vista del equipo, con clave. Crear ensayos y galpones, pasar el link,
  ver lo cargado, tabla de amoníaco tratado vs testigo, planilla CSV para Excel.
- `api/ensayo.js`, `api/equipo.js`, `api/foto.js`: funciones de Vercel. Datos en el esquema
  `ensayos` del Neon de CRIZA (migración `criza/migrations/006_ensayos_seguimiento.sql`)
  con un rol propio, `ensayos_web`, que solo ve ese esquema. Fotos en un Blob privado
  (`criza-ensayos-fotos`); se sirven a través de `api/foto.js`, nunca con link público.
- Variables en Vercel: `ENSAYOS_DATABASE_URL`, `EQUIPO_KEY` (sensibles) y
  `BLOB_READ_WRITE_TOKEN`. Copia local en `.env.local` (fuera de git).
  **No correr `vercel env pull` ni `vercel link`**: reescriben `.env.local` y las variables
  sensibles no se descargan. Para regenerar la clave de la base y la del equipo:
  `python ../criza/scripts/crear_rol_ensayos.py [--rotar-clave-equipo]` y volver a cargarlas
  con `vercel env add`.
