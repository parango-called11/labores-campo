/**
 * Labores en campo · Sierra Viva — enlace entre las tablets y Google.
 * Va pegado a la hoja «2026-12-02_Labores_campo_resultados_v01» (OPERACION/01_produccion/01.06_labores).
 *
 *  GET  ?accion=listas&clave=…  → personas activas (solo nombre, cédula y si es líder), válvulas, plano de siembra y labores.
 *  POST {accion:'enviar', clave, dia} → agrega las filas y entregas del día. Si ya llegaron, no las repite.
 *
 * Nunca escribe en las hojas de AppSheet. De «Empleados final» solo lee nombre, apellido, cédula, estado, cargo y área.
 */

const FUENTES = {
  empleados: { id: '1FZLXn3zwSca7mPVo2cmCc9GVvcoKMArmrB7EIlTTsG0', gid: 686399959 },
  plano:     { id: '1brwFfzv6od2Sg3Jn86vgiUs8t3-Xg95bd1tS0pzqJPI', gid: 0 },
  labores:   { id: '1Cp8CJ0aRr2RpOA0gAVRscYSRJ-PebxxXOjKzUPjFqSk', gid: 0 },
  // Exporte de válvulas del 11-nov en appsheet_exportes. Cambiar cuando haya una hoja de válvulas en las carpetas.
  valvulas:  { id: '10ZXI0C0pj7VDYyaByn0d1jtfKnsBvvSTGfaqVX1OxOk', gid: null },
};
const AREAS = ['Operativa', 'Lider / Produccion', 'Administracion / produccion'];

const COLUMNAS_FILAS = ['uniqueid', 'Fecha', 'Valvula', 'Empleado', 'Cantidad Cosechado', 'Cantidad Empacado', 'Horas', 'Labor',
  'Observaciones', 'Hora Inicio', 'Hora Final', 'Presentacion', 'Cantidad 250', 'Cantidad 125', 'Camas', 'Dia de la Semana',
  'Metros', 'plantas', 'resumen', 'Empleado_nombre', 'Valvula_nombre', 'Labor_nombre', 'Entregas', 'Lider', 'Fuente',
  'Tablet', 'Envio', 'Recibido', 'Estado AppSheet'];
const COLUMNAS_ENTREGAS = ['id', 'tramo', 'cantidad', 'hora', 'Envio', 'Recibido'];
const COLUMNAS_ENVIOS = ['Envio', 'Fecha', 'Lider', 'Tablet', 'Version', 'Filas recibidas', 'Filas nuevas', 'Entregas nuevas', 'Recibido'];

/** Correr una vez desde el editor: crea las pestañas y la clave. La clave queda en el registro de ejecución. */
function configurar() {
  const ss = SpreadsheetApp.getActive();
  hoja_(ss, 'Filas', COLUMNAS_FILAS);
  hoja_(ss, 'Entregas', COLUMNAS_ENTREGAS);
  hoja_(ss, 'Envios', COLUMNAS_ENVIOS);
  const props = PropertiesService.getScriptProperties();
  let clave = props.getProperty('CLAVE');
  if (!clave) {
    clave = Utilities.getUuid().slice(0, 8).toUpperCase();
    props.setProperty('CLAVE', clave);
  }
  const l = listas_();
  Logger.log('CLAVE para las tablets: ' + clave);
  Logger.log('Listas: %s personas, %s líderes, %s válvulas, %s labores, %s camas',
    l.personas.length, l.personas.filter(p => p.l).length, l.valvulas.length, l.labores.length,
    Object.values(l.plano).reduce((a, x) => a + x.length, 0));
}

function doGet(e) {
  try {
    revisarClave_(e.parameter.clave);
    if (e.parameter.accion !== 'listas') throw new Error('acción desconocida');
    return json_(Object.assign({ ok: true }, listas_()));
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    const body = JSON.parse(e.postData.contents);
    revisarClave_(body.clave);
    if (body.accion !== 'enviar') throw new Error('acción desconocida');
    lock.waitLock(30000);
    return json_(Object.assign({ ok: true }, guardarDia_(body.dia)));
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

/* ---------- listas ---------- */

function listas_() {
  const emp = tabla_(FUENTES.empleados);
  const personas = emp
    .filter(r => String(r['Estado']).trim().toLowerCase() === 'activo' && AREAS.includes(String(r['AREA']).trim()))
    .map(r => ({
      n: (String(r['Nombre']) + ' ' + String(r['Apellido'])).replace(/\s+/g, ' ').trim().toUpperCase(),
      c: String(r['Cedula (ID)']).trim(),
      // Líder: si el cargo lo dice o si está en el área «Lider / Produccion» (ej. Rubén Darío Castro figura como operario).
      l: /L[IÍ]DER/i.test(String(r['CARGO'])) || /^L[IÍ]DER/i.test(String(r['AREA']).trim()) ? 1 : 0,
    }))
    .filter(p => p.n && p.c)
    .sort((a, b) => a.n.localeCompare(b.n));

  const valvulas = tabla_(FUENTES.valvulas)
    .filter(r => r['Row ID'])
    .map(r => {
      const nombre = String(r['Nombre']).trim();
      return { id: String(r['Row ID']).trim(), c: nombre.split(' -')[0].trim(), n: nombre };
    })
    .sort((a, b) => orden_(a.c) - orden_(b.c) || a.c.localeCompare(b.c));

  const plano = {};
  const vistos = {};
  tabla_(FUENTES.plano).forEach(r => {
    const v = String(r['VALVULA']).trim(), cama = num_(r['Cama']);
    if (!v || r['Cama'] === '' ) return;
    const k = v + '|' + cama;
    if (vistos[k]) return; // cama repetida en el plano: se toma la primera
    vistos[k] = 1;
    (plano[v] = plano[v] || []).push([cama, String(r['Lado']).trim(), Math.round(num_(r['PLANTAS'])),
      redondo_(num_(r['mtr'])), redondo_(num_(r['M2']))]);
  });
  Object.values(plano).forEach(l => l.sort((a, b) => a[0] - b[0]));

  const labores = tabla_(FUENTES.labores)
    .filter(r => r['Row ID'])
    .map(r => [String(r['Row ID']).trim(), String(r['Labor']).trim(), String(r['Unidad Medida']).trim()]);

  return { personas, valvulas, plano, labores, generado: new Date().toISOString() };
}

/* ---------- recepción ---------- */

function guardarDia_(dia) {
  if (!dia || !dia.id || !Array.isArray(dia.filas)) throw new Error('envío incompleto');
  const ss = SpreadsheetApp.getActive();
  const hF = hoja_(ss, 'Filas', COLUMNAS_FILAS), hE = hoja_(ss, 'Entregas', COLUMNAS_ENTREGAS), hV = hoja_(ss, 'Envios', COLUMNAS_ENVIOS);
  const ahora = new Date();
  const cEst = COLUMNAS_FILAS.indexOf('Estado AppSheet');
  const fila = f => COLUMNAS_FILAS.map(c => {
    if (c === 'Fecha') return fecha_(f.Fecha);
    if (c === 'Tablet') return dia.tablet || '';
    if (c === 'Envio') return dia.id;
    if (c === 'Recibido') return ahora;
    if (c === 'Estado AppSheet') return 'pendiente';
    const v = f[c];
    return v === undefined || v === null ? '' : v;
  });

  // Filas que ya están: índice por uniqueid con su estado.
  const nF = hF.getLastRow() - 1;
  const previas = nF > 0 ? hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getValues() : [];
  const donde = {};
  previas.forEach((r, i) => { donde[String(r[0])] = { i, estado: String(r[cEst]) }; });

  const nuevas = [], tocados = new Set();
  let actualizadas = 0, bloqueadas = 0;
  dia.filas.forEach(f => {
    if (!f.uniqueid) return;
    const id = String(f.uniqueid), ya = donde[id];
    if (!ya) { nuevas.push(fila(f)); tocados.add(id); return; }
    if (!dia.reemplazar) return;
    if (ya.estado !== 'pendiente') { bloqueadas++; return; }   // ya pasó a AppSheet: no se toca
    hF.getRange(ya.i + 2, 1, 1, COLUMNAS_FILAS.length).setValues([fila(f)]);
    actualizadas++; tocados.add(id);
  });
  if (nuevas.length) {
    const r0 = hF.getLastRow() + 1;
    hF.getRange(r0, 1, nuevas.length, COLUMNAS_FILAS.length).setValues(nuevas);
  }
  if (nuevas.length || actualizadas) {
    const n = hF.getLastRow() - 1;
    hF.getRange(2, COLUMNAS_FILAS.indexOf('Fecha') + 1, n, 1).setNumberFormat('yyyy-mm-dd');
  }

  // Entregas: las de las filas nuevas o corregidas se reemplazan completas.
  const llegan = (dia.entregas || []).filter(x => x.id && tocados.has(String(x.tramo)));
  const nE = hE.getLastRow() - 1;
  const prevE = nE > 0 ? hE.getRange(2, 1, nE, COLUMNAS_ENTREGAS.length).getValues() : [];
  const quedan = prevE.filter(r => !tocados.has(String(r[1])));
  const nuevasE = llegan.map(x => [x.id, x.tramo, Number(x.cantidad) || 0, x.hora ? new Date(x.hora) : '', dia.id, ahora]);
  if (quedan.length !== prevE.length) {
    if (nE > 0) hE.getRange(2, 1, nE, COLUMNAS_ENTREGAS.length).clearContent();
    const todas = quedan.concat(nuevasE);
    if (todas.length) hE.getRange(2, 1, todas.length, COLUMNAS_ENTREGAS.length).setValues(todas);
  } else if (nuevasE.length) {
    hE.getRange(hE.getLastRow() + 1, 1, nuevasE.length, COLUMNAS_ENTREGAS.length).setValues(nuevasE);
  }
  if (nuevasE.length) hE.getRange(2, 4, hE.getLastRow() - 1, 1).setNumberFormat('yyyy-mm-dd hh:mm');

  hV.appendRow([dia.id, fecha_(dia.fecha), dia.lider || '', dia.tablet || '', dia.version || '', dia.filas.length,
    nuevas.length + (actualizadas ? ' (+' + actualizadas + ' corregidas)' : '') + (bloqueadas ? ' (' + bloqueadas + ' ya en AppSheet)' : ''), nuevasE.length, ahora]);
  return { nuevas: nuevas.length, actualizadas, bloqueadas, entregas: nuevasE.length };
}

/* ---------- utilidades ---------- */

function revisarClave_(c) {
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave || String(c || '').trim().toUpperCase() !== clave) throw new Error('clave incorrecta');
}

function tabla_(f) {
  const ss = SpreadsheetApp.openById(f.id);
  const sh = f.gid === null ? ss.getSheets()[0] : ss.getSheets().find(s => s.getSheetId() === f.gid);
  if (!sh) throw new Error('no encuentro la pestaña de ' + ss.getName());
  const v = sh.getDataRange().getValues();
  const h = v.shift().map(x => String(x).trim());
  return v.map(r => { const o = {}; h.forEach((k, i) => { if (k) o[k] = r[i]; }); return o; });
}

function hoja_(ss, nombre, cols) {
  let sh = ss.getSheetByName(nombre);
  if (!sh) {
    sh = ss.insertSheet(nombre);
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function idsExistentes_(sh) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return new Set();
  return new Set(sh.getRange(2, 1, n, 1).getValues().map(r => String(r[0])));
}

function fecha_(s) {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : s;
}
function num_(x) { const n = typeof x === 'number' ? x : parseFloat(String(x).replace(',', '.')); return isNaN(n) ? 0 : n; }
function redondo_(x) { return Math.round(x * 100) / 100; }
function orden_(c) {
  if (/^\d+$/.test(c)) return Number(c);
  if (/^\d+C$/.test(c)) return Number(c.slice(0, -1)) + 0.5;
  if (/^E\d/.test(c)) return 100 + Number(c.slice(1));
  if (/^BK\d/.test(c)) return 200 + Number(c.slice(2));
  return 900;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
