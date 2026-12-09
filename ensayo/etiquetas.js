// Nombres y textos compartidos por la página del encargado y la del equipo.
window.ENSAYO_ETIQUETAS = (() => {
  const TIPOS = {
    recorrida: 'Recorrida',
    aplicacion: 'Aplicación de BACTAR-P',
    agua: 'Agua agregada',
    aviso_vaciado: 'Aviso de vaciado',
    vaciado: 'Vaciado terminado',
    sanidad: 'Sanidad y mortandad',
    muestra: 'Muestra de purín',
    nota: 'Nota',
  };
  const OLOR = ['Sin olor', 'Leve', 'Molesto', 'Fuerte'];
  const MOSCAS = ['No hay', '+', '++', '+++'];
  const TIEMPOS = { menos_1h: 'Menos de 1 h', '1_2h': '1 a 2 h', '2_4h': '2 a 4 h', mas_4h: 'Más de 4 h' };
  const BARRO = { nada: 'Nada', menos_5: 'Menos de 5 cm', '5_15': '5 a 15 cm', '15_30': '15 a 30 cm', mas_30: 'Más de 30 cm' };
  const PROBLEMAS = { respiratorio: 'Respiratorio', digestivo: 'Digestivo', cojeras: 'Cojeras', otro: 'Otro' };
  const CAMBIOS = {
    nada: 'Nada cambió', agua: 'Agua o bebederos', alimento: 'Alimento o ración', lavado: 'Lavado o desinfectante',
    medicacion: 'Medicación', ventilacion: 'Ventilación', animales: 'Cantidad de animales', otro: 'Otro',
  };
  const MOMENTO = { inicio: 'Inicio del ensayo', vaciado: 'Antes de un vaciado', final: 'Final del ensayo', otro: 'Otro momento' };

  const coma = (n) => (n === undefined || n === null ? '' : String(n).replace('.', ','));
  const fechaLinda = (iso) => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}/${a}`; };
  const min = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

  // Texto corto de lo cargado en un registro, para listas e historial.
  function resumen(tipo, d) {
    d = d || {};
    const p = [];
    if (d.nh3_ppm !== undefined) p.push(`amoníaco ${coma(d.nh3_ppm)} ppm`);
    if (d.olor !== undefined) p.push(d.olor === 0 ? 'sin olor' : `olor ${min(OLOR[d.olor])}`);
    if (d.costra) p.push(`costra ${d.costra}`);
    if (d.moscas !== undefined) p.push(d.moscas ? `moscas ${MOSCAS[d.moscas]}` : 'sin moscas');
    if (d.larvas !== undefined) p.push(d.larvas ? 'con larvas' : 'sin larvas');
    if (d.cambios) p.push(d.cambios.includes('nada') ? 'sin cambios de manejo' : 'cambió: ' + d.cambios.map((x) => min(CAMBIOS[x])).join(', '));
    if (d.litros_producto !== undefined) p.push(`${coma(d.litros_producto)} L de producto`);
    if (d.litros_agua !== undefined) p.push(`${coma(d.litros_agua)} L de agua para aplicar`);
    if (d.segun_cronograma) p.push('según cronograma');
    if (d.litros !== undefined) p.push(`${coma(d.litros)} L agregados`);
    if (d.lectura_medidor !== undefined) p.push(`medidor ${coma(d.lectura_medidor)} ${d.unidad_medidor === 'm3' ? 'm³' : d.unidad_medidor === 'litros' ? 'L' : ''}`.trim());
    if (d.fecha_prevista) p.push(`vacían el ${fechaLinda(d.fecha_prevista)}${d.hora ? ' a las ' + d.hora : ''}`);
    if (d.vaciado) p.push(`vaciado ${d.vaciado}`);
    if (d.tiempo_descarga) p.push(`descarga ${min(TIEMPOS[d.tiempo_descarga])}`);
    if (d.tiempo_limpieza) p.push(`limpieza ${min(TIEMPOS[d.tiempo_limpieza])}`);
    if (d.obstrucciones !== undefined) p.push(d.obstrucciones ? 'con obstrucciones' : 'sin obstrucciones');
    if (d.floculos !== undefined) p.push(d.floculos ? 'con flóculos' : 'sin flóculos');
    if (d.barro) p.push(`barro: ${min(BARRO[d.barro])}`);
    if (d.muertos !== undefined) p.push(d.muertos === 1 ? '1 muerto' : `${d.muertos} muertos`);
    if (d.problemas) p.push('problemas: ' + d.problemas.map((x) => min(PROBLEMAS[x])).join(', '));
    if (d.tratamientos) p.push(`tratamientos: ${d.tratamientos}`);
    if (d.peso_promedio_kg !== undefined) p.push(`peso ${coma(d.peso_promedio_kg)} kg`);
    if (d.momento) p.push(min(MOMENTO[d.momento]));
    if (d.texto) p.push(d.texto);
    if (d.nota) p.push(d.nota);
    if (d.audios) p.push(d.audios.length === 1 ? 'nota de voz' : `${d.audios.length} notas de voz`);
    return p.join(' · ');
  }

  return { TIPOS, OLOR, MOSCAS, TIEMPOS, BARRO, PROBLEMAS, MOMENTO, CAMBIOS, coma, fechaLinda, resumen };
})();
