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
  // Histórico de cosecha de AppSheet (exporte de «Copia de Labor» hasta el 7-dic-2026, pasado a Sheets).
  // Para refrescarlo: importar un exporte nuevo en esa hoja (Archivo → Importar → Reemplazar hoja actual).
  historico: { id: '1Y582p1vr5eedTiTw2X078Y8HymSSkpJLDOWldKjD5zM', gid: null },
};
// Destino del pase automático: hoja viva de AppSheet «Producción 2026», pestaña «Copia de Labor».
// Autorizado por Pedro Arango el 19-dic-2026 (excepción HARNESS §5 pedida a Tecnología y Gerencia).
const DESTINO = { id: '1a1jQlzyKjNWfsTOvLQ0l6TDznBg1n2EyIiALXW7dA-0', hoja: 'Copia de Labor' };
const RESULTADOS_ID = '1mgnwormCvdSo9OjUmekx4BzB5WVCzwQ-pCEBb3WMyS8';
const AVISAR_A = 'parango@calledfrut.co';
// Alertas de lo que se pasó: a Karen (revisa en AppSheet, sin acceso a las hojas), con copia a Pedro.
const ALERTAS_A = 'asistenteproduccion@calledfrut.co', ALERTAS_CC = 'parango@calledfrut.co';
// Labores que llevan válvula: en el histórico de «Copia de Labor» (exporte del 2-dic) la tienen en ≥90 % de los registros
// (Cosecha, Peinada, abonada granular, Poda, Desmalece, mantenimiento cubre suelo, peinada ampliacion, RALEO, Halando poda,
// Botada de poda, FRAMBUESA DESOJANDO, aporcada), más Peinar y Podar (nueva, siempre por camas).
const LABORES_CON_VALVULA = ['LR7I1ZUd5a4umFklm9cCs0', '5gAZdlgBGJYOWDu215HWlL', '4sutSSfCE8DeGTLIOldxSx', 'eJbFoSqC3RX4d7n3s8aVf6', 'iDHUvgz2Pk4AA64ef7bvL7', 'fZ5hVwEQZkVWlajvOqTSzm', 'GqafijdeYNSoVCyrtDrvT4', 'G1sGGWMBBJd5U0Az15IxWL', '8d546a69-3582-42a4-ab06-a1c36df06ec2', 'e5549a42-05ab-4892-986e-558ea29cb718', 'm7nIQ9NKHaQFk8xJLJL6nS', 'c9d5a0f7', 'uhUUT6usdWLJZekdwamjxb'];
// Otras alertas del correo a Karen.
const ALERTA = { horasDia: 11, rendBajo: 10, desde: '05:00', hasta: '19:00', faltaH: 1 };
// Meta de horas por día (domingo=0), igual que en la app. Para «pocas horas» se usa la menor entre la meta y la mediana del día
// (así un festivo o un día corto para todos no alerta a nadie).
const META_DIA = { 0: 4, 1: 9.5, 2: 8.5, 3: 7.5, 4: 10, 5: 6.5, 6: 6.5 };
const COLUMNAS_PASES = ['Hora', 'Origen', 'Pasadas', 'Ya estaban', 'Con horas mal', 'Con alerta', 'Filas en Copia de Labor', 'Nota', 'Pocas horas'];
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
    // La pestaña «AppSheet» ya no se rehace con cada envío: solo con el menú «Actualizar pestaña AppSheet».
    // Así lo que se copia es exactamente lo que después se marca como pasado.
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
    .addItem('Pasar a AppSheet ahora', 'menuPasar')
    .addSeparator()
    .addItem('Actualizar análisis de rendimientos', 'menuAnalisis')
    .addSeparator()
    .addItem('Activar pase automático (8 a. m. y 7 p. m., lun–sáb)', 'activarPaseAutomatico')
    .addToUi();
}
function menuActualizar() {
  const n = armarAppSheet_(SpreadsheetApp.getActive());
  SpreadsheetApp.getActive().toast(n + ' fila(s) pendientes en la pestaña AppSheet' +
    (ultimasRojas_ ? '. ✖ ' + ultimasRojas_ + ' fila(s) en ROJO con horas mal: corregir antes de pegar' : '') +
    (ultimoAviso_ ? '. ⚠ ' + ultimoAviso_ + ' fila(s) en naranja con alerta: la nota en Empleado dice por qué.' : ''), 'Labores campo', 10);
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

let ultimoAviso_ = 0, ultimasRojas_ = 0;
/** Filas pendientes de «Filas» con las columnas de «Copia de Labor»: {filas, malas, ids (uniqueid en «Filas»)}. */
function pendientesAS_(ss) {
  const hF = hoja_(ss, 'Filas', COLUMNAS_FILAS);
  textoFilas_(hF);
  const tz = ss.getSpreadsheetTimeZone();
  const nF = hF.getLastRow() - 1;
  const val = nF > 0 ? hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getValues() : [];
  const txt = nF > 0 ? hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getDisplayValues() : [];
  const C = {}; COLUMNAS_FILAS.forEach((c, i) => C[c] = i);
  let sem = {}; try { sem = semanas_(); } catch (x) {}
  const ahora = new Date(), filas = [], malas = [], ids = [], info = [];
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
    ids.push(String(t[C['uniqueid']]));
    info.push({ nombre: t[C['Empleado_nombre']], valvula: t[C['Valvula_nombre']], labor: t[C['Labor_nombre']], lider: t[C['Lider']] });
  });
  return { filas, malas, ids, info, tz };
}

/** Rendimiento alto: suma por fecha + empleado + presentación (solo cosecha). Devuelve una función fila → {q,h} o null. */
function altoDe_(filas, tz) {
  const col = c => COLUMNAS_AS.indexOf(c);
  const K = r => [Utilities.formatDate(r[col('Fecha')], tz, 'yyyy-MM-dd'), r[col('Empleado')], r[col('Presentacion')]].join('|'), g = {};
  filas.forEach(r => { if (r[col('Labor')] !== COSECHA || !r[col('Presentacion')]) return;
    const o = g[K(r)] = g[K(r)] || { q: 0, h: 0 }; o.q += num_(r[col('Cantidad Cosechado')]); o.h += num_(r[col('Horas')]); });
  return r => { const pr = String(r[col('Presentacion')]), o = r[col('Labor')] === COSECHA ? g[K(r)] : null;
    return o && o.h && o.q / o.h > (ALTO[pr] || 1e9) ? o : null; };
}

/**
 * Motivos de alerta por fila (lista de textos; vacía = sin alerta). Se revisa por persona y día con las filas pendientes.
 * Horas mal · rendimiento alto · rendimiento bajo · cosecha sin clams en el día · labor sin válvula · más de 11 h en el día ·
 * horarios que se cruzan · la persona con dos líderes el mismo día · hora fuera de 5 a. m.–7 p. m. · sin empleado.
 */
function alertasDe_(P) {
  const tz = P.tz, col = c => COLUMNAS_AS.indexOf(c), alto = altoDe_(P.filas, tz), M = P.filas.map(() => []);
  const min = x => { const m = String(x || '').match(/^(\d{2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const r1 = x => Math.round(x * 10) / 10, grupos = {};
  P.filas.forEach((f, i) => {
    const lab = f[col('Labor')], h = num_(f[col('Horas')]), ini = min(f[col('Hora Inicio')]), fin = min(f[col('Hora Final')]);
    if (P.malas[i]) M[i].push(h === 0 ? 'Horas mal: 0 horas con cantidad o camas' : 'Horas mal: termina antes de empezar');
    const a = alto(f); if (a) M[i].push('Rendimiento alto: ' + Math.round(a.q / a.h) + ' clams/h en el día (' + a.q + ' en ' + r1(a.h) + ' h); normal hasta ' + ALTO[f[col('Presentacion')]]);
    if (!String(f[col('Valvula')]).trim() && (LABORES_CON_VALVULA.includes(lab) || String(f[col('Camas')]).trim())) M[i].push('Sin válvula (esta labor normalmente la lleva)');
    if (!String(f[col('Empleado')]).trim()) M[i].push('Sin empleado');
    if ((ini !== null && ini < min(ALERTA.desde)) || (fin !== null && fin > min(ALERTA.hasta))) M[i].push('Hora fuera de ' + ALERTA.desde + '–' + ALERTA.hasta);
    const k = Utilities.formatDate(f[col('Fecha')], tz, 'yyyy-MM-dd') + '|' + f[col('Empleado')];
    (grupos[k] = grupos[k] || []).push(i);
  });
  Object.keys(grupos).forEach(k => {
    if (!k.split('|')[1]) return;
    const g = grupos[k], H = g.reduce((s, i) => s + num_(P.filas[i][col('Horas')]), 0);
    const ultima = g.reduce((b, i) => (min(P.filas[i][col('Hora Final')]) || 0) >= (min(P.filas[b][col('Hora Final')]) || 0) ? i : b, g[0]);
    if (H > ALERTA.horasDia) M[ultima].push('Día de ' + r1(H) + ' h (más de ' + ALERTA.horasDia + ')');
    // Cosecha: horas sin clams en todo el día, o rendimiento muy bajo por presentación.
    const cos = g.filter(i => P.filas[i][col('Labor')] === COSECHA);
    const hC = cos.reduce((s, i) => s + num_(P.filas[i][col('Horas')]), 0), qC = cos.reduce((s, i) => s + num_(P.filas[i][col('Cantidad Cosechado')]), 0);
    if (cos.length && hC > 0 && qC === 0) cos.forEach(i => M[i].push('Cosecha sin clams en todo el día (' + r1(hC) + ' h)'));
    ['250', '125'].forEach(pr => {
      const c = cos.filter(i => String(P.filas[i][col('Presentacion')]) === pr), hh = c.reduce((s, i) => s + num_(P.filas[i][col('Horas')]), 0),
        qq = c.reduce((s, i) => s + num_(P.filas[i][col('Cantidad Cosechado')]), 0);
      if (hh >= 1 && qq > 0 && qq / hh < ALERTA.rendBajo) c.forEach(i => M[i].push('Rendimiento bajo: ' + r1(qq / hh) + ' clams/h ' + pr + ' g en el día (' + qq + ' en ' + r1(hh) + ' h)'));
    });
    // Horarios que se cruzan.
    const t = g.map(i => ({ i, a: min(P.filas[i][col('Hora Inicio')]), b: min(P.filas[i][col('Hora Final')]) })).filter(o => o.a !== null && o.b !== null && o.b > o.a).sort((x, y) => x.a - y.a);
    for (let j = 1; j < t.length; j++) for (let m = 0; m < j; m++) if (t[j].a < t[m].b) {
      [t[j], t[m]].forEach(o => { if (!M[o.i].some(x => x.startsWith('Horario se cruza'))) M[o.i].push('Horario se cruza con otro registro de la misma persona'); });
    }
    const lid = [...new Set(g.map(i => String(P.info[i].lider || '').trim()).filter(Boolean))];
    if (lid.length > 1) g.forEach(i => M[i].push('Registrada por dos líderes el mismo día: ' + lid.join(' y ')));
  });
  return M;
}

/** Rehace la pestaña «AppSheet» con las filas pendientes de «Filas». Devuelve cuántas quedaron. */
function armarAppSheet_(ss) {
  const hA = hoja_(ss, 'AppSheet', COLUMNAS_AS);
  const P = pendientesAS_(ss), filas = P.filas, malas = P.malas, tz = P.tz;
  // Encabezado siempre al día; se borra lo anterior y se escribe lo pendiente.
  hA.getRange(1, 1, 1, COLUMNAS_AS.length).setValues([COLUMNAS_AS]).setFontWeight('bold');
  const nA = Math.max(hA.getLastRow() - 1, 0), anchoA = Math.max(hA.getLastColumn(), COLUMNAS_AS.length);
  if (nA) hA.getRange(2, 1, nA, anchoA).clearContent().clearNote().setBackground(null);
  if (!filas.length) return 0;
  const n = filas.length, col = c => COLUMNAS_AS.indexOf(c) + 1;
  const M = alertasDe_(P);
  TEXTO_AS.forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('@'));
  hA.getRange(2, 1, n, COLUMNAS_AS.length).setValues(filas.map(r => r.map((x, j) => TEXTO_AS.includes(COLUMNAS_AS[j]) ? String(x) : x)));
  hA.getRange(2, col('Fecha'), n, 1).setNumberFormat('d/m/yyyy');
  hA.getRange(2, col('TimeStamp'), n, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
  ['Horas', 'Rendimiento Cosecha', 'Cantidad Empacado'].forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('0.00'));
  ['Hora Inicio', 'Hora Final'].forEach(c => hA.getRange(2, col(c), n, 1).setNumberFormat('hh:mm:ss'));
  hA.getRange(2, col('Empleado'), n, 1).setNotes(M.map(m => [m.join('. ')]));
  let altas = 0;
  filas.forEach((r, i) => {
    if (malas[i]) hA.getRange(i + 2, 1, 1, COLUMNAS_AS.length).setBackground('#fde2e0');
    else if (M[i].length) { hA.getRange(i + 2, 1, 1, COLUMNAS_AS.length).setBackground('#ffe2b0'); altas++; }
  });
  ultimoAviso_ = altas; ultimasRojas_ = malas.filter(Boolean).length;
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

/* ---------- pase directo a «Copia de Labor» ---------- */

/** Menú: pasa ahora, después de confirmar. */
function menuPasar() {
  const ui = SpreadsheetApp.getUi(), ss = SpreadsheetApp.getActive();
  const P = pendientesAS_(ss), rojas = P.malas.filter(Boolean).length;
  if (!P.filas.length) { ui.alert('No hay filas pendientes para pasar a AppSheet.'); return; }
  if (ui.alert('Pasar a AppSheet', P.filas.length + ' fila(s) se agregan al final de «Copia de Labor»' +
      (rojas ? ' (' + rojas + ' con horas mal: van con alerta a Karen)' : '') + '. ¿Seguir?', ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  const r = pasarAppSheet_(ss, 'menú');
  ui.alert('Pasar a AppSheet', resumenPase_(r), ui.ButtonSet.OK);
}

/** Activador: lunes a sábado. */
function paseAutomatico() {
  const ss = SpreadsheetApp.openById(RESULTADOS_ID);
  if (Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'u') === '7') return;   // domingo
  pasarAppSheet_(ss, 'automático');
}

/** Correr una vez (menú o editor): deja el pase a las 8 a. m. y 7 p. m. Pide permiso para activadores y correo. */
function activarPaseAutomatico() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'paseAutomatico').forEach(t => ScriptApp.deleteTrigger(t));
  [8, 19].forEach(h => ScriptApp.newTrigger('paseAutomatico').timeBased().atHour(h).nearMinute(0).everyDays(1).inTimezone('America/Bogota').create());
  try { SpreadsheetApp.getActive().toast('Pase automático activo: 8 a. m. y 7 p. m., lunes a sábado.', 'Labores campo', 8); } catch (x) {}
}

function resumenPase_(r) {
  if (r.error) return 'No se pasó nada: ' + r.error;
  return r.pasadas + ' fila(s) pasadas a «Copia de Labor»' + (r.rango ? ' (filas ' + r.rango + ')' : '') +
    (r.ya ? '. ' + r.ya + ' ya estaban allá y solo se marcaron' : '') +
    (r.rojas ? '. ' + r.rojas + ' con horas mal' : '') +
    (r.alertas ? '. ' + r.alertas + ' con alerta' : '') + (r.cortas ? '. ' + r.cortas + ' persona(s) con pocas horas hoy' : '') +
    (r.alertas || r.cortas ? ' (correo a Karen)' : '') + '.';
}

/**
 * Agrega al final de «Copia de Labor» todas las filas pendientes y las marca como pasadas.
 * Las que tienen alerta (ver alertasDe_) van en un correo a Karen con copia a Pedro.
 * Busca cada columna por su nombre en el encabezado: si falta alguna, no escribe nada.
 * No repite un uniqueid que ya esté en la hoja. Deja registro en «Pases_AppSheet» y avisa por correo si algo falla o quedan filas en rojo.
 */
function pasarAppSheet_(ss, origen) {
  const lock = LockService.getScriptLock(); lock.waitLock(60000);
  const r = { pasadas: 0, ya: 0, rojas: 0, alertas: 0, rango: '', error: '' };
  try {
    const P = pendientesAS_(ss), tz = P.tz, M = alertasDe_(P);
    const idx = P.filas.map((f, i) => i), alertas = [];
    if (idx.length) {
      const dest = SpreadsheetApp.openById(DESTINO.id).getSheetByName(DESTINO.hoja);
      if (!dest) throw new Error('no se encontró la pestaña «' + DESTINO.hoja + '»');
      const ancho = dest.getLastColumn(), enc = dest.getRange(1, 1, 1, ancho).getDisplayValues()[0].map(x => String(x).trim());
      const pos = {}; enc.forEach((c, j) => { if (c && !(c in pos)) pos[c] = j + 1; });
      const faltan = COLUMNAS_AS.filter(c => !(c in pos));
      if (faltan.length) throw new Error('en «' + DESTINO.hoja + '» no están las columnas: ' + faltan.join(', '));
      // Última fila con uniqueid (otras columnas pueden tener fórmulas hasta abajo).
      const colId = pos['uniqueid'], maxF = dest.getMaxRows();
      const colA = dest.getRange(1, colId, maxF, 1).getDisplayValues().map(x => String(x[0]).trim());
      let ultima = colA.length; while (ultima > 1 && !colA[ultima - 1]) ultima--;
      const existentes = new Set(colA.slice(1, ultima));
      const nuevos = [], yaIds = [];
      idx.forEach(i => { const u = String(P.filas[i][COLUMNAS_AS.indexOf('uniqueid')]); existentes.has(u) ? yaIds.push(P.ids[i]) : nuevos.push(i); });
      const pasadosIds = [];
      if (nuevos.length) {
        const r0 = ultima + 1, n = nuevos.length;
        if (r0 + n - 1 > maxF) dest.insertRowsAfter(maxF, r0 + n - 1 - maxF);
        // Las filas destino deben estar vacías en las columnas que se escriben.
        const cols = COLUMNAS_AS.map(c => pos[c]);
        const ocupada = cols.some(c => dest.getRange(r0, c, n, 1).getDisplayValues().some(x => String(x[0]).trim() !== ''));
        if (ocupada) throw new Error('las filas ' + r0 + ' a ' + (r0 + n - 1) + ' de «' + DESTINO.hoja + '» no están vacías');
        const valor = (c, x) => TEXTO_AS.includes(c) ? String(x) : (c === 'Empleado' && /^\d+$/.test(String(x)) ? Number(x) : x);
        // Se escribe por bloques de columnas seguidas, para no tocar columnas que no son nuestras.
        const orden = COLUMNAS_AS.map((c, k) => ({ c, k, col: pos[c] })).sort((a, b) => a.col - b.col), bloques = [];
        orden.forEach(o => { const b = bloques[bloques.length - 1]; if (b && o.col === b.col0 + b.items.length) b.items.push(o); else bloques.push({ col0: o.col, items: [o] }); });
        bloques.forEach(b => {
          b.items.forEach((o, j) => { if (TEXTO_AS.includes(o.c)) dest.getRange(r0, b.col0 + j, n, 1).setNumberFormat('@'); });
          dest.getRange(r0, b.col0, n, b.items.length).setValues(nuevos.map(i => b.items.map(o => valor(o.c, P.filas[i][o.k]))));
        });
        SpreadsheetApp.flush();
        const leido = dest.getRange(r0, colId, n, 1).getDisplayValues().map(x => String(x[0]));
        const esperado = nuevos.map(i => String(P.filas[i][COLUMNAS_AS.indexOf('uniqueid')]));
        if (leido.join('|') !== esperado.join('|')) throw new Error('al releer «' + DESTINO.hoja + '» los uniqueid no coinciden (filas ' + r0 + '–' + (r0 + n - 1) + '); revisar a mano');
        nuevos.forEach((i, k) => {
          pasadosIds.push(P.ids[i]);
          if (P.malas[i]) r.rojas++;
          if (M[i].length) { r.alertas++; alertas.push({ i, motivos: M[i] }); }
        });
        r.pasadas = n; r.rango = r0 + '–' + (r0 + n - 1);
      }
      r.ya = yaIds.length;
      marcarPasadas_(ss, pasadosIds.concat(yaIds), origen);
    }
    const cortos = cortosHoy_(ss, tz, origen);
    r.cortas = cortos.length;
    if (alertas.length || cortos.length) try { correoAlertas_(P, alertas, origen, tz, cortos); } catch (x) { r.error = 'pasaron bien, pero no se pudo enviar el correo de alertas: ' + (x.message || x); }
    armarAppSheet_(ss);
  } catch (x) {
    r.error = String(x.message || x);
  } finally { lock.releaseLock(); }
  registrarPase_(ss, origen, r);
  if (r.error) {
    try {
      MailApp.sendEmail(AVISAR_A, 'Error en el pase de labores a AppSheet',
        'Pase ' + origen + ' de ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm') + ':\n\n' + resumenPase_(r) +
        '\n\nHoja de resultados: https://docs.google.com/spreadsheets/d/' + RESULTADOS_ID + '/edit');
    } catch (x) {}
  }
  return r;
}

/** Correo a Karen (copia a Pedro) con las filas pasadas que tienen alerta. Sin enlaces a las hojas: todo va en el correo. */
/**
 * Personas con pocas horas HOY (sumando todo lo que subieron las tablets, pasado o no). Solo en el pase automático de la noche,
 * cuando el día ya cerró. Pocas = menos que (la menor entre la meta del día y la mediana de horas del día) − ALERTA.faltaH.
 */
function cortosHoy_(ss, tz, origen) {
  if (origen !== 'automático' || Number(Utilities.formatDate(new Date(), tz, 'H')) < 18) return [];
  const hF = ss.getSheetByName('Filas'), nF = hF.getLastRow() - 1; if (nF < 1) return [];
  const C = {}; COLUMNAS_FILAS.forEach((c, i) => C[c] = i);
  const val = hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getValues(), txt = hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getDisplayValues();
  const hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), P = {};
  val.forEach((v, i) => {
    const t = txt[i], f = v[C['Fecha']] instanceof Date || esFecha_(v[C['Fecha']]) ? v[C['Fecha']] : fecha_(t[C['Fecha']]);
    if (!esFecha_(f) || Utilities.formatDate(f, tz, 'yyyy-MM-dd') !== hoy) return;
    const e = String(t[C['Empleado']]).trim(); if (!e) return;
    const o = P[e] = P[e] || { e, n: t[C['Empleado_nombre']], h: 0, lab: [], lid: [] };
    o.h += num_(v[C['Horas']]);
    const l = t[C['Labor_nombre']] + (t[C['Valvula_nombre']] ? ' ' + String(t[C['Valvula_nombre']]).split(' -')[0] : '') + ' ' + hora_(t[C['Hora Inicio']]).slice(0, 5) + '–' + hora_(t[C['Hora Final']]).slice(0, 5);
    o.lab.push(l); if (t[C['Lider']] && !o.lid.includes(t[C['Lider']])) o.lid.push(t[C['Lider']]);
  });
  const ps = Object.values(P), hs = ps.map(o => o.h).filter(h => h > 0).sort((a, b) => a - b);
  if (hs.length < 3) return [];
  const med = hs[Math.floor(hs.length / 2)], meta = META_DIA[new Date(hoy + 'T12:00:00').getDay()], ref = Math.min(meta, med);
  const out = ps.filter(o => o.h < ref - ALERTA.faltaH).sort((a, b) => a.h - b.h)
    .map(o => ({ fecha: hoy, nombre: o.n || o.e, horas: Math.round(o.h * 100) / 100, ref, meta, med, lab: o.lab.sort((a, b) => a.slice(-11).localeCompare(b.slice(-11))).join('; '), lider: o.lid.join(', ') }));
  return out;
}

function correoAlertas_(P, alertas, origen, tz, cortos) {
  cortos = cortos || [];
  const col = c => COLUMNAS_AS.indexOf(c), e = x => String(x === undefined || x === null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const hora = x => (x instanceof Date || esFecha_(x)) ? Utilities.formatDate(x, tz, 'HH:mm') : String(x || '').slice(0, 5);
  const filas = alertas.map(({ i, motivos }) => {
    const f = P.filas[i], inf = P.info[i], esC = f[col('Labor')] === COSECHA, esE = f[col('Labor')] === EMPAQUE;
    const cant = esC ? f[col('Cantidad Cosechado')] + ' clams ' + f[col('Presentacion')] + ' g' : esE ? f[col('Cantidad Empacado')] + ' clams ' + f[col('Presentacion')] + ' g'
      : (f[col('Camas')] ? 'camas ' + f[col('Camas')] : '');
    return [Utilities.formatDate(f[col('Fecha')], tz, 'd/M/yyyy'), inf.nombre || f[col('Empleado')], inf.labor, inf.valvula, hora(f[col('Hora Inicio')]) + '–' + hora(f[col('Hora Final')]),
      f[col('Horas')], cant, motivos.join('. '), inf.lider, f[col('uniqueid')]];
  });
  const enc = ['Fecha', 'Persona', 'Labor', 'Válvula', 'Horario', 'Horas', 'Cantidad', 'Alerta', 'Líder', 'uniqueid'];
  const td = 'style="border:1px solid #ccc;padding:4px 6px;font-size:13px;vertical-align:top"';
  const tabla = (enc, filas) => '<table style="border-collapse:collapse"><tr>' + enc.map(h => '<th ' + td + '>' + h + '</th>').join('') + '</tr>' +
    filas.map(r => '<tr>' + r.map(x => '<td ' + td + '>' + e(x) + '</td>').join('') + '</tr>').join('') + '</table>';
  const encC = ['Fecha', 'Persona', 'Horas en el día', 'Esperado', 'Lo registrado', 'Líder'];
  const filasC = cortos.map(o => [o.fecha, o.nombre, o.horas, o.ref + ' h', o.lab, o.lider]);
  const html = '<p>Hola Karen,</p>' +
    (alertas.length ? '<p>En el pase ' + origen + ' de las labores de las tablets a AppSheet pasaron <b>' + alertas.length +
    ' registro(s) con alerta</b>. Por favor revísalos en AppSheet y corrígelos si hace falta (se buscan por el uniqueid).</p>' + tabla(enc, filas) : '') +
    (cortos.length ? '<p><b>' + cortos.length + ' persona(s) con pocas horas hoy</b> (más de ' + ALERTA.faltaH + ' h por debajo de lo esperado). ' +
    'Puede ser un permiso o una salida temprana, o que al líder le faltó registrar una labor. Por favor confírmalo con el líder.</p>' + tabla(encC, filasC) +
    '<p style="color:#666;font-size:12px">Esperado: la menor entre la meta del día (' + cortos[0].meta + ' h) y lo que trabajó la mayoría del equipo hoy (' + cortos[0].med + ' h).</p>' : '') +
    '<p style="color:#666;font-size:12px">Qué revisa: horas mal (cantidad o camas con 0 horas, o fin antes del inicio); rendimiento alto (más de ' + ALTO['250'] +
    ' clams/h en 250 g o ' + ALTO['125'] + ' en 125 g en el día) o bajo (menos de ' + ALERTA.rendBajo + '); cosecha sin clams en todo el día; ' +
    'labor sin válvula cuando normalmente la lleva; más de ' + ALERTA.horasDia + ' h en el día; horarios que se cruzan; la misma persona con dos líderes; ' +
    'horas fuera de ' + ALERTA.desde + '–' + ALERTA.hasta + '; registro sin empleado.</p>';
  const texto = (alertas.length ? 'Registros con alerta pasados a AppSheet:\n\n' + filas.map(r => r.join(' | ')).join('\n') + '\n\n' : '') +
    (cortos.length ? 'Personas con pocas horas hoy (confirmar con el líder):\n\n' + filasC.map(r => r.join(' | ')).join('\n') : '');
  const asunto = 'Labores con alerta pasadas a AppSheet (' + [alertas.length ? alertas.length + ' registros' : '', cortos.length ? cortos.length + ' con pocas horas' : ''].filter(Boolean).join(', ') + ')';
  MailApp.sendEmail({ to: ALERTAS_A, cc: ALERTAS_CC, subject: asunto, body: texto, htmlBody: html });
}

function marcarPasadas_(ss, ids, origen) {
  if (!ids.length) return;
  const hF = ss.getSheetByName('Filas'), nF = hF.getLastRow() - 1, set = new Set(ids);
  const cEst = COLUMNAS_FILAS.indexOf('Estado AppSheet') + 1;
  const est = hF.getRange(2, cEst, nF, 1).getValues(), id = hF.getRange(2, 1, nF, 1).getDisplayValues();
  const marca = 'pasada ' + Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm') + (origen === 'automático' ? ' auto' : '');
  est.forEach((r, i) => { if (r[0] === 'pendiente' && set.has(String(id[i][0]))) r[0] = marca; });
  hF.getRange(2, cEst, nF, 1).setValues(est);
}

function registrarPase_(ss, origen, r) {
  try {
    const h = hoja_(ss, 'Pases_AppSheet', COLUMNAS_PASES);
    h.getRange(1, 1, 1, COLUMNAS_PASES.length).setValues([COLUMNAS_PASES]);
    h.appendRow([new Date(), origen, r.pasadas, r.ya, r.rojas, r.alertas, r.rango, r.error || '', r.cortas || 0]);
  } catch (x) {}
}

/* ---------- análisis de rendimientos (cosecha, clams/hora, 250 y 125 por separado) ---------- */

function analisisHorario() {
  armarAnalisis_(SpreadsheetApp.openById('1mgnwormCvdSo9OjUmekx4BzB5WVCzwQ-pCEBb3WMyS8'));
}

function menuAnalisis() {
  const ss = SpreadsheetApp.getActive();
  const r = armarAnalisis_(ss);
  PropertiesService.getScriptProperties().setProperty('ANALISIS', String(Date.now()));
  ss.toast(r.registros + ' registros de cosecha (' + r.tablet + ' de tablets, ' + r.appsheet + ' de AppSheet). ' +
    r.revisar + ' casos en R_Revisar.', 'Análisis actualizado', 10);
}

/** Registros de cosecha: tablets («Filas») + histórico de AppSheet. Un día de una persona que está en las tablets no se toma del histórico. */
function registrosCosecha_(ss) {
  const tz = ss.getSpreadsheetTimeZone(), iso = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const fISO = v => {
    if (esFecha_(v)) return iso(v);
    const t = String(v || '').trim(); let m;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    if ((m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
    return '';
  };
  // Nombres: de «Empleados final» solo nombre, apellido y cédula.
  const nombres = {};
  tabla_(FUENTES.empleados).forEach(r => {
    const c = String(r['Cedula (ID)']).trim();
    if (c) nombres[c] = (String(r['Nombre']) + ' ' + String(r['Apellido'])).replace(/\s+/g, ' ').trim().toUpperCase();
  });
  const valv = {};
  tabla_(FUENTES.valvulas).forEach(r => { const id = String(r['Row ID']).trim(); if (id) valv[id] = String(r['Nombre']).trim().split(' -')[0].trim(); });

  const out = [], tablet = new Set();
  const hF = ss.getSheetByName('Filas'), nF = hF ? hF.getLastRow() - 1 : 0;
  if (nF > 0) {
    const C = {}; COLUMNAS_FILAS.forEach((c, i) => C[c] = i);
    const val = hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getValues(), txt = hF.getRange(2, 1, nF, COLUMNAS_FILAS.length).getDisplayValues();
    val.forEach((v, i) => {
      const t = txt[i];
      if (String(v[C['Labor']]) !== COSECHA) return;
      const pr = String(t[C['Presentacion']]).trim(); if (pr !== '125' && pr !== '250') return;
      const f = fISO(v[C['Fecha']]) || fISO(t[C['Fecha']]); if (!f) return;
      const e = String(t[C['Empleado']]).trim(), q = num_(v[C['Cantidad Cosechado']]), h = num_(v[C['Horas']]);
      if (!q && !h) return;
      const vid = String(t[C['Valvula']]).trim();
      out.push({ f, e, n: nombres[e] || String(t[C['Empleado_nombre']]) || e, v: vid, vn: valv[vid] || String(t[C['Valvula_nombre']]).split(' -')[0] || vid,
        pr, q, h, lid: String(t[C['Lider']]).trim(), id: String(t[C['uniqueid']]), ini: hora_(t[C['Hora Inicio']]), fin: hora_(t[C['Hora Final']]), src: 'Tablet' });
      tablet.add(f + '|' + e);
    });
  }
  const nT = out.length;
  tabla_(FUENTES.historico).forEach(r => {
    if (String(r['Labor']).trim() !== COSECHA) return;
    if (/subida app nueva/i.test(String(r['Observaciones'] || ''))) return;   // ya está en las tablets
    const pr = String(r['Presentacion']).trim(); if (pr !== '125' && pr !== '250') return;
    const f = fISO(r['Fecha']); if (!f) return;
    const e = String(r['Empleado']).trim();
    if (tablet.has(f + '|' + e)) return;
    const q = num_(String(r['Cantidad Cosechado']).replace(/,/g, '')), h = num_(r['Horas']);
    if (!q && !h) return;
    const vid = String(r['Valvula']).trim();
    out.push({ f, e, n: nombres[e] || e, v: vid, vn: valv[vid] || vid, pr, q, h, lid: '', id: '', ini: '', fin: '', src: 'AppSheet' });
  });
  return { regs: out, nT, nA: out.length - nT };
}

/** Semana sábado–viernes, como Semana Ref: {k:'2026-S50', desde, hasta}. */
function semanaDe_(f) {
  const p = f.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]), w = d.getDay();
  d.setDate(d.getDate() + (w === 6 ? 2 : w === 0 ? 1 : 0));          // sábado y domingo → lunes
  const lun = new Date(d); lun.setDate(d.getDate() - (d.getDay() - 1));
  const de = new Date(lun); de.setDate(lun.getDate() - 2);
  const ha = new Date(lun); ha.setDate(lun.getDate() + 4);
  const s = x => x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
  return { k: d.getFullYear() + '-S' + ('0' + weeknum_(d)).slice(-2), desde: s(de), hasta: s(ha) };
}

function armarAnalisis_(ss) {
  const R = registrosCosecha_(ss), regs = R.regs, r1 = x => Math.round(x * 10) / 10, rate = (q, h) => h ? r1(q / h) : '';
  const alto = (q, h, pr) => h > 0 && q / h > ALTO[pr];
  const sem = {}; regs.forEach(r => { if (!sem[r.f]) sem[r.f] = semanaDe_(r.f); });
  const add = (m, k, init) => m[k] || (m[k] = init());
  const uniq = a => Array.from(new Set(a.filter(Boolean))).join(', ');

  // R_Diario: persona + día + presentación
  const D = {};
  regs.forEach(r => { const o = add(D, r.f + '|' + r.e + '|' + r.pr, () => ({ f: r.f, e: r.e, n: r.n, pr: r.pr, q: 0, h: 0, lid: [], vn: [], src: r.src }));
    o.q += r.q; o.h += r.h; o.lid.push(r.lid); o.vn.push(r.vn); });
  const dias = Object.values(D).sort((a, b) => b.f.localeCompare(a.f) || a.n.localeCompare(b.n) || a.pr.localeCompare(b.pr));
  escribir_(ss, 'R_Diario', ['Fecha', 'Semana', 'Persona', 'Cédula', 'Líder', 'Presentación', 'Horas', 'Clams', 'Clams/h', 'Alerta', 'Válvulas', 'Fuente'],
    dias.map(o => [o.f, sem[o.f].k, o.n, o.e, uniq(o.lid), Number(o.pr), r1(o.h), o.q, rate(o.q, o.h), alto(o.q, o.h, o.pr) ? 'ALTO' : '', uniq(o.vn), o.src]));

  // R_Semana: persona + semana + presentación, con puesto en la semana (solo quien tiene 4 h o más)
  const W = {};
  dias.forEach(o => { const s = sem[o.f], w = add(W, s.k + '|' + o.e + '|' + o.pr, () => ({ s, e: o.e, n: o.n, pr: o.pr, q: 0, h: 0, dias: 0, rs: [] }));
    w.q += o.q; w.h += o.h; w.dias++; if (o.h >= 1) w.rs.push(o.q / o.h); });
  const sems = Object.values(W);
  const grupos = {}; sems.forEach(w => { if (w.h >= 4) add(grupos, w.s.k + '|' + w.pr, () => []).push(w); });
  Object.values(grupos).forEach(g => { g.sort((a, b) => b.q / b.h - a.q / a.h); g.forEach((w, i) => { w.puesto = i + 1; w.de = g.length; }); });
  sems.sort((a, b) => b.s.k.localeCompare(a.s.k) || a.pr.localeCompare(b.pr) || (a.puesto || 1e9) - (b.puesto || 1e9) || a.n.localeCompare(b.n));
  escribir_(ss, 'R_Semana', ['Semana', 'Desde', 'Hasta', 'Persona', 'Cédula', 'Presentación', 'Días', 'Horas', 'Clams', 'Clams/h', 'Mejor día', 'Peor día', 'Puesto', 'De'],
    sems.map(w => [w.s.k, w.s.desde, w.s.hasta, w.n, w.e, Number(w.pr), w.dias, r1(w.h), w.q, rate(w.q, w.h),
      w.rs.length ? r1(Math.max.apply(null, w.rs)) : '', w.rs.length ? r1(Math.min.apply(null, w.rs)) : '', w.puesto || '', w.de || '']));

  // R_Lider: líder + día + presentación (solo tablets: AppSheet no guarda el líder)
  const L = {};
  dias.forEach(o => { const lid = uniq(o.lid); if (!lid) return;
    const l = add(L, o.f + '|' + lid + '|' + o.pr, () => ({ f: o.f, lid, pr: o.pr, q: 0, h: 0, p: new Set(), al: 0 }));
    l.q += o.q; l.h += o.h; l.p.add(o.e); if (alto(o.q, o.h, o.pr)) l.al++; });
  escribir_(ss, 'R_Lider', ['Fecha', 'Semana', 'Líder', 'Presentación', 'Personas', 'Horas', 'Clams', 'Clams/h', 'En alerta', '% en alerta'],
    Object.values(L).sort((a, b) => b.f.localeCompare(a.f) || a.lid.localeCompare(b.lid) || a.pr.localeCompare(b.pr))
      .map(l => [l.f, sem[l.f].k, l.lid, Number(l.pr), l.p.size, r1(l.h), l.q, rate(l.q, l.h), l.al, l.p.size ? Math.round(l.al / l.p.size * 100) : 0]));

  // R_Valvula: válvula + día + presentación
  const V = {};
  regs.forEach(r => { const v = add(V, r.f + '|' + r.vn + '|' + r.pr, () => ({ f: r.f, vn: r.vn, pr: r.pr, q: 0, h: 0, p: new Set(), src: new Set() }));
    v.q += r.q; v.h += r.h; v.p.add(r.e); v.src.add(r.src); });
  escribir_(ss, 'R_Valvula', ['Fecha', 'Semana', 'Válvula', 'Presentación', 'Personas', 'Horas', 'Clams', 'Clams/h', 'Fuente'],
    Object.values(V).sort((a, b) => b.f.localeCompare(a.f) || orden_(a.vn) - orden_(b.vn) || a.vn.localeCompare(b.vn) || a.pr.localeCompare(b.pr))
      .map(v => [v.f, sem[v.f].k, v.vn, Number(v.pr), v.p.size, r1(v.h), v.q, rate(v.q, v.h), Array.from(v.src).join(', ')]));

  // R_Hora: por franja horaria (solo tablets, que tienen horas y la hora de cada entrega)
  const tz = ss.getSpreadsheetTimeZone(), minDe = s => { const m = String(s).match(/(\d+):(\d+)/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const H = {}, porId = {};
  regs.forEach(r => {
    if (r.src !== 'Tablet') return; porId[r.id] = r;
    const a = minDe(r.ini), b = minDe(r.fin); if (a === null || b === null || b <= a) return;
    const k = r.h / ((b - a) / 60);                       // descuenta desayuno/almuerzo en proporción
    for (let hh = Math.floor(a / 60); hh * 60 < b; hh++) {
      const ov = Math.min(b, hh * 60 + 60) - Math.max(a, hh * 60); if (ov <= 0) continue;
      add(H, r.f + '|' + hh + '|' + r.pr, () => ({ f: r.f, hh, pr: r.pr, h: 0, q: 0 })).h += ov / 60 * k;
    }
  });
  const cuentaE = {};
  const hE = ss.getSheetByName('Entregas'), nE = hE ? hE.getLastRow() - 1 : 0;
  if (nE > 0) hE.getRange(2, 1, nE, COLUMNAS_ENTREGAS.length).getValues().forEach(e => {
    const r = porId[String(e[1])]; if (!r || !esFecha_(e[3])) return;
    const hh = Number(Utilities.formatDate(e[3], tz, 'H')), mm = hh * 60 + Number(Utilities.formatDate(e[3], tz, 'mm'));
    const a = minDe(r.ini), b = minDe(r.fin);
    const ok = !(a === null || b === null || mm < a - 5 || mm > b + 60);   // anotada fuera de su tramo (ej. pasada después): no sirve para la curva
    const c = add(cuentaE, r.f, () => ({ si: 0, no: 0 })); ok ? c.si++ : c.no++;
    if (!ok) return;
    add(H, r.f + '|' + hh + '|' + r.pr, () => ({ f: r.f, hh, pr: r.pr, h: 0, q: 0 })).q += num_(e[2]);
  });
  // Días en que la mayoría de entregas se anotaron fuera de su tramo: sin curva por hora (las horas solas la bajarían).
  Object.keys(H).forEach(k => { const c = cuentaE[H[k].f]; if (!c || c.no > c.si) delete H[k]; });
  escribir_(ss, 'R_Hora', ['Fecha', 'Hora', 'Presentación', 'Horas-persona', 'Clams', 'Clams/h'],
    Object.values(H).sort((a, b) => b.f.localeCompare(a.f) || a.hh - b.hh || a.pr.localeCompare(b.pr))
      .map(x => [x.f, ('0' + x.hh).slice(-2) + ':00', Number(x.pr), r1(x.h), x.q, rate(x.q, x.h)]));

  // R_Revisar: últimos 60 días
  const desde = Utilities.formatDate(new Date(Date.now() - 60 * 864e5), tz, 'yyyy-MM-dd'), rev = [];
  dias.forEach(o => { if (o.f >= desde && alto(o.q, o.h, o.pr))
    rev.push([o.f, o.n, uniq(o.lid), Number(o.pr), 'Rendimiento alto', r1(o.q / o.h) + ' clams/h (' + o.q + ' en ' + r1(o.h) + ' h); normal hasta ' + ALTO[o.pr], o.src]); });
  regs.forEach(r => { if (r.f < desde) return;
    if (r.q > 0 && !r.h) rev.push([r.f, r.n, r.lid, Number(r.pr), 'Clams con 0 horas', r.q + ' clams en ' + r.vn, r.src]);
    if (r.ini && r.fin && minDe(r.fin) < minDe(r.ini)) rev.push([r.f, r.n, r.lid, Number(r.pr), 'Termina antes de empezar', r.ini + ' → ' + r.fin, r.src]); });
  const PD = {}; dias.forEach(o => { const x = add(PD, o.f + '|' + o.e, () => ({ o, h: 0 })); x.h += o.h; });
  Object.values(PD).forEach(x => { if (x.o.f >= desde && x.h > 11) rev.push([x.o.f, x.o.n, uniq(x.o.lid), '', 'Más de 11 horas en el día', r1(x.h) + ' h de cosecha', x.o.src]); });
  rev.sort((a, b) => b[0].localeCompare(a[0]) || String(a[1]).localeCompare(String(b[1])));
  escribir_(ss, 'R_Revisar', ['Fecha', 'Persona', 'Líder', 'Presentación', 'Qué revisar', 'Detalle', 'Fuente'], rev);

  // Pestañas cortas para el tablero de gerencia (T_*)
  const hoy = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), haceD = n => Utilities.formatDate(new Date(Date.now() - n * 864e5), tz, 'yyyy-MM-dd');
  const TS = {};
  dias.forEach(o => { const s = sem[o.f], t = add(TS, s.k + '|' + o.pr, () => ({ s, pr: o.pr, p: new Set(), h: 0, q: 0, al: 0 }));
    t.p.add(o.e); t.h += o.h; t.q += o.q; if (alto(o.q, o.h, o.pr)) t.al++; });
  escribir_(ss, 'T_Semanas', ['Semana', 'Desde', 'Hasta', 'Presentación', 'Personas', 'Horas', 'Clams', 'Clams/h', 'Días en alerta'],
    Object.values(TS).sort((a, b) => a.s.k.localeCompare(b.s.k) || a.pr.localeCompare(b.pr))
      .map(t => [t.s.k, t.s.desde, t.s.hasta, Number(t.pr), t.p.size, r1(t.h), t.q, rate(t.q, t.h), t.al]));
  const ultimas = Array.from(new Set(sems.map(w => w.s.k))).sort().slice(-12), en12 = new Set(ultimas);
  escribir_(ss, 'T_Personas', ['Semana', 'Persona', 'Presentación', 'Días', 'Horas', 'Clams', 'Clams/h', 'Puesto', 'De'],
    sems.filter(w => en12.has(w.s.k) && w.h >= 1).sort((a, b) => a.s.k.localeCompare(b.s.k) || a.pr.localeCompare(b.pr) || (a.puesto || 1e9) - (b.puesto || 1e9))
      .map(w => [w.s.k, w.n, Number(w.pr), w.dias, r1(w.h), w.q, rate(w.q, w.h), w.puesto || '', w.de || '']));
  const d14 = haceD(14), TH = {};
  Object.values(H).forEach(x => { if (x.f < d14) return; const t = add(TH, x.hh + '|' + x.pr, () => ({ hh: x.hh, pr: x.pr, d: new Set(), h: 0, q: 0 })); t.d.add(x.f); t.h += x.h; t.q += x.q; });
  escribir_(ss, 'T_Hora', ['Hora', 'Presentación', 'Días', 'Horas-persona', 'Clams', 'Clams/h'],
    Object.values(TH).filter(t => t.h >= 1).sort((a, b) => a.hh - b.hh || a.pr.localeCompare(b.pr))
      .map(t => [('0' + t.hh).slice(-2) + ':00', Number(t.pr), t.d.size, r1(t.h), t.q, rate(t.q, t.h)]));
  const d28 = haceD(28), TV = {};
  Object.values(V).forEach(v => { if (v.f < d28) return; const t = add(TV, v.vn + '|' + v.pr, () => ({ vn: v.vn, pr: v.pr, p: new Set(), h: 0, q: 0 }));
    v.p.forEach(x => t.p.add(x)); t.h += v.h; t.q += v.q; });
  escribir_(ss, 'T_Valvulas', ['Válvula', 'Presentación', 'Personas', 'Horas', 'Clams', 'Clams/h'],
    Object.values(TV).filter(t => t.h >= 2).sort((a, b) => orden_(a.vn) - orden_(b.vn) || a.vn.localeCompare(b.vn) || a.pr.localeCompare(b.pr))
      .map(t => [t.vn, Number(t.pr), t.p.size, r1(t.h), t.q, rate(t.q, t.h)]));
  escribir_(ss, 'T_Revisar', ['Fecha', 'Persona', 'Líder', 'Presentación', 'Qué revisar', 'Detalle', 'Fuente'], rev.filter(r => r[0] >= d14));
  const ultimo = dias.length ? dias[0].f : '';
  escribir_(ss, 'T_Info', ['Actualizado', 'Último día con datos', 'Registros tablets', 'Registros AppSheet', 'Umbral 250', 'Umbral 125'],
    [[Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd HH:mm'), ultimo, R.nT, R.nA, ALTO['250'], ALTO['125']]]);

  return { registros: regs.length, tablet: R.nT, appsheet: R.nA, revisar: rev.length };
}

/** Reescribe una pestaña de análisis completa, con filtro en el encabezado. */
function escribir_(ss, nombre, cols, filas) {
  let sh = ss.getSheetByName(nombre);
  if (!sh) sh = ss.insertSheet(nombre);
  const f0 = sh.getFilter(); if (f0) f0.remove();
  sh.clearContents();
  const n = filas.length + 1, need = Math.max(n, 2);
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
  if (filas.length) {
    ['Fecha', 'Desde', 'Hasta', 'Hora', 'Semana', 'Actualizado', 'Último día con datos'].forEach(c => { const j = cols.indexOf(c); if (j >= 0) sh.getRange(2, j + 1, filas.length, 1).setNumberFormat('@'); });
    sh.getRange(2, 1, filas.length, cols.length).setValues(filas);
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, n, cols.length).createFilter();
}

/* ---------- utilidades ---------- */
function esFecha_(x) { return Object.prototype.toString.call(x) === '[object Date]' && !isNaN(x); }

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
