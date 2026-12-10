/**
 * Labores en campo · Sierra Viva — enlace entre las tablets y Google.
 * Va pegado a la hoja «2026-12-02_Labores_campo_resultados_v01» (OPERACION/01_produccion/01.06_labores).
 *
 *  GET  ?accion=listas&clave=…  → personas activas (solo nombre, cédula y si es líder), válvulas, plano de siembra y labores.
 *  POST {accion:'enviar', clave, dia} → agrega las filas y entregas del día. Si ya llegaron, no las repite.
 *  Pestaña «AppSheet»: las filas pendientes de todas las tablets con las columnas de «Copia de Labor», listas para
 *  copiar y pegar (Ctrl+Shift+V) en la hoja viva. Menú «Labores campo» → «Marcar como pasadas a AppSheet».
 *
 * Nunca escribe en las hojas de AppSheet. De «Empleados final» solo lee nombre, apellido, cédula, estado, cargo y área.
 */

const FUENTES = {
  empleados: { id: '1FZLXn3zwSca7mPVo2cmCc9GVvcoKMArmrB7EIlTTsG0', gid: 686399959 },
  plano:     { id: '1brwFfzv6od2Sg3Jn86vgiUs8t3-Xg95bd1tS0pzqJPI', gid: 0 },
  labores:   { id: '1Cp8CJ0aRr2RpOA0gAVRscYSRJ-PebxxXOjKzUPjFqSk', gid: 0 },
  // Exporte de válvulas del 11-nov en appsheet_exportes. Cambiar cuando haya una hoja de válvulas en las carpetas.
  valvulas:  { id: '10ZXI0C0pj7VDYyaByn0d1jtfKnsBvvSTGfaqVX1OxOk', gid: null },
  // «Semana_espejo» (copia de la tabla Semana de AppSheet): Row ID, Semana, Año.
  semanas:   { id: '1559HvqmJpyuFxrnzQ5gQxRE0CC7AoQsUVSBOHbxsNl8', gid: 0 },
};
const COSECHA = 'LR7I1ZUd5a4umFklm9cCs0', EMPAQUE = 'D4pnsMMepP4REmI_CSdRue';
// Rendimiento de cosecha (clams/hora por persona, día y presentación) por encima del cual se pide revisar.
const ALTO = { '250': 50, '125': 70 };
// Columnas de «Copia de Labor» en su orden (sin las tres columnas semanales del final).
const COLUMNAS_AS = ['uniqueid', 'Fecha', 'Valvula', 'Empleado', 'Cantidad Cosechado', 'Cantidad Empacado', 'Horas', 'Labor',
  'Rendimiento Cosecha', 'Rendimiento Empaque', 'Semana', 'Semana Ref', 'Observaciones', 'Hora Inicio', 'Hora Final', 'TimeStamp',
  'Presentacion', 'Cantidad 250', 'Cantidad 125', 'Camas', 'Dia de la Semana', 'Fecha Numero', 'Año', 'Clamshell 125',
  'Clamshell 250', 'Metros', 'plantas', 'resumen'];
// Columnas que van como texto para que la hoja no las convierta en número o fecha.
const TEXTO_AS = ['uniqueid', 'Valvula', 'Labor', 'Semana Ref', 'Camas', 'Observaciones', 'Presentacion'];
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
  armarAppSheet_(ss);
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
    const r = guardarDia_(body.dia);
    try { armarAppSheet_(SpreadsheetApp.getActive()); } catch (x) { r.avisoAppSheet = String(x.message || x); }
    return json_(Object.assign({ ok: true }, r));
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

  let semanas = {};
  try { semanas = semanas_(); } catch (x) {}
  return { personas, valvulas, plano, labores, semanas, generado: new Date().toISOString() };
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
  // Un id como «895e1200» la hoja lo volvía número: se indexa también por su valor numérico para reconocerlo.
  previas.forEach((r, i) => { donde[typeof r[0] === 'number' ? 'n' + r[0] : String(r[0])] = { i, estado: String(r[cEst]) }; });
  const buscar = id => donde[id] || (/^[0-9]*e?[0-9]+$/i.test(id) && isFinite(Number(id)) ? donde['n' + Number(id)] : undefined);

  const nuevas = [], tocados = new Set();
  let actualizadas = 0, bloqueadas = 0;
  dia.filas.forEach(f => {
    if (!f.uniqueid) return;
    const id = String(f.uniqueid), ya = buscar(id);
    if (!ya) { nuevas.push(fila(f)); tocados.add(id); return; }
    if (!dia.reemplazar) return;
    if (ya.estado !== 'pendiente') { bloqueadas++; return; }   // ya pasó a AppSheet: no se toca
    hF.getRange(ya.i + 2, 1, 1, COLUMNAS_FILAS.length).setValues([fila(f)]);
    actualizadas++; tocados.add(id);
  });
  textoFilas_(hF);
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

/* ---------- pestaña AppSheet ---------- */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Labores campo')
    .addItem('Actualizar pestaña AppSheet', 'menuActualizar')
    .addItem('Marcar como pasadas a AppSheet', 'menuMarcar')
    .addToUi();
}
function menuActualizar() {
  const n = armarAppSheet_(SpreadsheetApp.getActive());
  SpreadsheetApp.getActive().toast(n + ' fila(s) pendientes en la pestaña AppSheet' +
    (ultimoAviso_ ? '. ⚠ ' + ultimoAviso_ + ' fila(s) en naranja con rendimiento alto: revisar (la nota en Empleado dice cuánto).' : ''), 'Labores campo', 10);
}
/** Marca como «pasada» cada fila que está hoy en la pestaña AppSheet. Después ya no se listan ni se pueden cambiar desde las tablets. */
function menuMarcar() {
  const ss = SpreadsheetApp.getActive(), ui = SpreadsheetApp.getUi();
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const hA = ss.getSheetByName('AppSheet');
    const n = hA ? hA.getLastRow() - 1 : 0;
    if (n < 1) { ui.alert('No hay filas pendientes en la pestaña AppSheet.'); return; }
    const ids = new Set(hA.getRange(2, 1, n, 1).getDisplayValues().map(r => String(r[0])));
    if (ui.alert('Marcar ' + ids.size + ' fila(s) como pasadas a AppSheet',
      'Hágalo solo después de pegarlas en «Copia de Labor». Estas filas salen de la pestaña y las tablets ya no las pueden cambiar.',
      ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
    const hF = ss.getSheetByName('Filas'), nF = hF.getLastRow() - 1;
    const cEst = COLUMNAS_FILAS.indexOf('Estado AppSheet') + 1;
    const est = hF.getRange(2, cEst, nF, 1).getValues(), id = hF.getRange(2, 1, nF, 1).getDisplayValues();
    const marca = 'pasada ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm');
    let m = 0;
    est.forEach((r, i) => { if (r[0] === 'pendiente' && ids.has(String(id[i][0]))) { r[0] = marca; m++; } });
    hF.getRange(2, cEst, nF, 1).setValues(est);
    armarAppSheet_(ss);
    ss.toast(m + ' fila(s) marcadas como pasadas a AppSheet');
  } finally { lock.releaseLock(); }
}

let ultimoAviso_ = 0;
/** Rehace la pestaña «AppSheet» con las filas pendientes de «Filas». Devuelve cuántas quedaron. */
function armarAppSheet_(ss) {
  const hF = hoja_(ss, 'Filas', COLUMNAS_FILAS), hA = hoja_(ss, 'AppSheet', COLUMNAS_AS);
  textoFilas_(hF);
  const tz = ss.getSpreadsheetTimeZone();
  const nF = hF.getLastRow() - 1;
  const val = nF > 0 ? hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getValues() : [];
  const txt = nF > 0 ? hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getDisplayValues() : [];
  const C = {}; COLUMNAS_FILAS.forEach((c, i) => C[c] = i);
  let sem = {}; try { sem = semanas_(); } catch (x) {}
  const ahora = new Date(), filas = [], malas = [];
  val.forEach((v, i) => {
    if (String(v[C['Estado AppSheet']]) !== 'pendiente') return;
    const t = txt[i], f = v[C['Fecha']] instanceof Date ? v[C['Fecha']] : fecha_(t[C['Fecha']]);
    if (!(f instanceof Date)) return;
    const lab = String(v[C['Labor']]), esC = lab === COSECHA, esE = lab === EMPAQUE, cl = esC || esE;
    const q = num_(esC ? v[C['Cantidad Cosechado']] : esE ? v[C['Cantidad Empacado']] : 0), h = num_(v[C['Horas']]);
    const ini = hora_(t[C['Hora Inicio']]), fin = hora_(t[C['Hora Final']]);
    const c125 = cl ? num_(v[C['Cantidad 125']]) : 0, c250 = cl ? num_(v[C['Cantidad 250']]) : 0;
    const camas = String(t[C['Camas']] || '');
    if (!q && !camas && !h) return;   // fila vacía (versiones viejas de la app): no se pasa
    const o = {
      uniqueid: idAS_(v[C['uniqueid']], t, C), Fecha: f, Valvula: t[C['Valvula']], Empleado: t[C['Empleado']],
      'Cantidad Cosechado': esC ? q : '', 'Cantidad Empacado': esE ? q : '', Horas: h, Labor: lab,
      'Rendimiento Cosecha': esC && h ? redondo_(q / h) : 0, 'Rendimiento Empaque': 0,
      Semana: weeknum_(f), 'Semana Ref': sem[semanaClave_(f)] || '', Observaciones: t[C['Observaciones']],
      'Hora Inicio': ini, 'Hora Final': fin, TimeStamp: v[C['Recibido']] instanceof Date ? v[C['Recibido']] : ahora,
      Presentacion: cl ? t[C['Presentacion']] : '', 'Cantidad 250': c250, 'Cantidad 125': c125, Camas: camas,
      'Dia de la Semana': t[C['Dia de la Semana']], 'Fecha Numero': Number(Utilities.formatDate(f, tz, 'yyyyMMdd')),
      'Año': f.getFullYear(), 'Clamshell 125': c125, 'Clamshell 250': c250,
      Metros: num_(v[C['Metros']]), plantas: num_(v[C['plantas']]), resumen: num_(v[C['resumen']]),
    };
    filas.push(COLUMNAS_AS.map(c => o[c] === undefined || o[c] === null ? '' : o[c]));
    malas.push((fin && ini && fin < ini) || ((q > 0 || camas) && h === 0));
  });
  // Encabezado siempre al día; se borra lo anterior y se escribe lo pendiente.
  hA.getRange(1, 1, 1, COLUMNAS_AS.length).setValues([COLUMNAS_AS]).setFontWeight('bold');
  const nA = Math.max(hA.getLastRow() - 1, 0), anchoA = Math.max(hA.getLastColumn(), COLUMNAS_AS.length);
  if (nA) hA.getRange(2, 1, nA, anchoA).clearContent().clearNote().setBackground(null);
  if (!filas.length) return 0;
  const n = filas.length, col = c => COLUMNAS_AS.indexOf(c) + 1;
  // Rendimiento alto: suma por fecha + empleado + presentación (solo cosecha).
  const g = {}, K = r => [Utilities.formatDate(r[col('Fecha') - 1], tz, 'yyyy-MM-dd'), r[col('Empleado') - 1], r[col('Presentacion') - 1]].join('|');
  filas.forEach(r => { if (r[col('Labor') - 1] !== COSECHA || !r[col('Presentacion') - 1]) return;
    const o = g[K(r)] = g[K(r)] || { q: 0, h: 0 }; o.q += num_(r[col('Cantidad Cosechado') - 1]); o.h += num_(r[col('Horas') - 1]); });
  const alto = r => { const pr = String(r[col('Presentacion') - 1]), o = r[col('Labor') - 1] === COSECHA ? g[K(r)] : null;
    return o && o.h && o.q / o.h > (ALTO[pr] || 1e9) ? o : null; };
  TEXTO_AS.forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('@'));
  hA.getRange(2, 1, n, COLUMNAS_AS.length).setValues(filas.map(r => r.map((x, j) => TEXTO_AS.includes(COLUMNAS_AS[j]) ? String(x) : x)));
  hA.getRange(2, col('Fecha'), n, 1).setNumberFormat('d/m/yyyy');
  hA.getRange(2, col('TimeStamp'), n, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
  ['Horas', 'Rendimiento Cosecha', 'Cantidad Empacado'].forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('0.00'));
  ['Hora Inicio', 'Hora Final'].forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('hh:mm:ss'));
  hA.getRange(2, col('Empleado'), n, 1).setNotes(filas.map(r => { const o = alto(r);
    return [o ? 'Rendimiento alto ' + r[col('Presentacion') - 1] + ' g este día: ' + Math.round(o.q / o.h) + ' clams/h (' + o.q + ' en ' + o.h + ' h). Normal hasta ' + ALTO[r[col('Presentacion') - 1]] + '.' : '']; }));
  let altas = 0;
  filas.forEach((r, i) => {
    if (malas[i]) hA.getRange(i + 2, 1, 1, COLUMNAS_AS.length).setBackground('#fde2e0');
    else if (alto(r)) { hA.getRange(i + 2, 1, 1, COLUMNAS_AS.length).setBackground('#ffe2b0'); altas++; }
  });
  ultimoAviso_ = altas;
  return n;
}

/** En «Filas» los ids, válvulas, labores y camas van como texto (si no, «895e1200» se vuelve número). */
function textoFilas_(hF) {
  ['uniqueid', 'Valvula', 'Labor', 'Camas', 'Empleado'].forEach(c => hF.getRange(2, COLUMNAS_FILAS.indexOf(c) + 1, hF.getMaxRows() - 1, 1).setNumberFormat('@'));
}
/** uniqueid válido (8 hex). Si la hoja lo dañó, uno nuevo estable a partir de la fila. */
function idAS_(v, t, C) {
  const s = String(t[C['uniqueid']]);
  if (typeof v !== 'number' && /^[0-9a-f]{8}$/i.test(s)) return s;
  const base = [t[C['Envio']], t[C['Empleado']], t[C['Fecha']], t[C['Hora Inicio']], t[C['Labor']], t[C['Valvula']]].join('|');
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, base).slice(0, 4)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

/** {'2026-49': Row ID} desde «Semana_espejo». */
function semanas_() {
  const m = {};
  tabla_(FUENTES.semanas).forEach(r => {
    const id = String(r['Row ID'] || '').trim(), s = Number(r['Semana']), a = Number(r['Año']);
    if (id && s && a) m[a + '-' + s] = id;
  });
  return m;
}
/** WEEKNUM de Sheets/AppSheet: semanas que empiezan en domingo. */
function weeknum_(d) {
  const j = new Date(d.getFullYear(), 0, 1), doy = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - j) / 864e5);
  return Math.floor((doy + j.getDay()) / 7) + 1;
}
/** Fórmula de Semana Ref: sábado y domingo cuentan para la semana del lunes siguiente. */
function semanaClave_(f) {
  const d = new Date(f.getFullYear(), f.getMonth(), f.getDate()), w = d.getDay();
  d.setDate(d.getDate() + (w === 6 ? 2 : w === 0 ? 1 : 0));
  return d.getFullYear() + '-' + weeknum_(d);
}
/** «11:30», «11:30:00» o «7:05:00 a. m.» → «11:30:00» (la hoja lo guarda como hora). */
function hora_(s) {
  const m = String(s || '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?/i);
  if (!m) return '';
  let h = Number(m[1]);
  if (m[4]) { const pm = m[4].toLowerCase() === 'p'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
  return ('0' + h).slice(-2) + ':' + m[2] + ':' + (m[3] || '00');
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
