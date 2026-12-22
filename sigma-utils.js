/* ============================================================
   SIGMA — sigma-utils.js
   Funciones compartidas: acceso a datos, KPIs, UI helpers.
   Incluir este archivo en TODAS las páginas HTML del sistema.
   ============================================================ */

/* ---------------------------------------------------------------
   1. CONFIGURACIÓN
   Completar estos valores una sola vez. Todas las páginas los usan.
   --------------------------------------------------------------- */
const SIGMA_CONFIG = {
  // ID de la hoja de cálculo de Google Sheets (parte de la URL entre /d/ y /edit)
  SHEET_ID: "1dF9de0nLwpeNO6PojRYns_CA_Jig8r8mtCu-3EtfIOo",

  // gid de cada pestaña (se ve al final de la URL cuando abrís esa pestaña: #gid=XXXXXX)
  GIDS: {
    Mantenimientos: "0",
    Reparaciones_Programadas: "628447192",
    Imagenes: "661946164",
    Repuestos: "1311935837",
    Variables: "1551728370",
    Mediciones: "1051972276",
    Ordenes_de_Trabajo: "825527361",
    Equipos: "1296755573",
    Gestion_Tareas: "1475821035",
    Avances_Orden: "1691834187",
    Analisis_Sector: "925874317",
    // NUEVAS — crear estas dos pestañas en el Sheet y reemplazar "PENDIENTE_GID"
    // por el gid real (se ve en la URL al abrir la pestaña: #gid=XXXXXX)
    Paradas: "1157572522",
    Objetivos: "361240453"
  },

  // URL del Web App de Google Apps Script (para escrituras: altas, cambios de estado, mediciones)
  APPS_SCRIPT_URL: "https://script.google.com/macros/s/AKfycbxVMhCTV6aOiaHkE6au3cP2bzo_wt9iv15o8UwnEHra1tq8XPDEfxb1VlnZz4czHrH7/exec",

  // Refresco automático del panel de mediciones en tiempo real (ms)
  MEDICIONES_REFRESH_MS: 30000,

  // Campaña de molienda vigente (para "Avance de molienda" en el Dashboard)
  ZAFRA_INICIO: "2026-05-30",
  ZAFRA_DIAS_TOTALES: 130
};

/* ---------------------------------------------------------------
   2. SESIÓN, USUARIOS Y PERMISOS
   El navegador NO decide nada: guarda el token que entrega el servidor
   (Apps Script) y lo envía en cada pedido. Cada lectura y escritura se
   valida de nuevo en el servidor según el rol. Lo de acá (ocultar pantallas
   o botones) es solo comodidad: la seguridad real está en Code.gs.
   --------------------------------------------------------------- */

// Carpeta raíz del sitio (donde vive este archivo), sin importar la profundidad de la página.
const SIGMA_BASE_URL = (function(){
  try{ return new URL(".", document.currentScript.src).href; }
  catch(e){ return ""; }
})();

// Acceso directo en el celular: manifiesto + ícono para "Agregar a pantalla de inicio".
(function(){
  if(!SIGMA_BASE_URL) return;
  const h = document.head;
  [["manifest","manifest.webmanifest"],["apple-touch-icon","assets/apple-touch-icon.png"]].forEach(([rel,ruta]) => {
    if(h.querySelector(`link[rel="${rel}"]`)) return;
    const l = document.createElement("link"); l.rel = rel; l.href = SIGMA_BASE_URL + ruta; h.appendChild(l);
  });
  [["theme-color","#0b0716"],["apple-mobile-web-app-capable","yes"],["apple-mobile-web-app-title","SIGMA"]].forEach(([n,c]) => {
    if(h.querySelector(`meta[name="${n}"]`)) return;
    const m = document.createElement("meta"); m.name = n; m.content = c; h.appendChild(m);
  });
})();

const SIGMA_SESION_KEY = "sigma_sesion_v1";

function sigmaSesion(){
  try{
    const ses = JSON.parse(localStorage.getItem(SIGMA_SESION_KEY) || "null");
    if(!ses || !ses.token || !ses.expira || Date.now() > ses.expira){
      localStorage.removeItem(SIGMA_SESION_KEY);
      return null;
    }
    return ses;
  }catch(e){ return null; }
}

function sigmaGuardarSesion(ses){
  try{ localStorage.setItem(SIGMA_SESION_KEY, JSON.stringify(ses)); }catch(e){}
}

function sigmaIrALogin(){
  const volver = location.pathname + location.search + location.hash;
  location.replace(`${SIGMA_BASE_URL}login.html?volver=${encodeURIComponent(volver)}`);
}

function sigmaCerrarSesion(redirigir = true){
  try{ localStorage.removeItem(SIGMA_SESION_KEY); }catch(e){}
  if(redirigir) sigmaIrALogin();
}

function sigmaRol(){ const s = sigmaSesion(); return s ? s.rol : null; }
/** Pantalla a la que va cada rol al ingresar (el operario va directo a "Mis equipos"). */
function sigmaInicioURL(){ const s = sigmaSesion(); return `${SIGMA_BASE_URL}${(s && s.inicio) || "dashboard.html"}`; }
function sigmaUsuarioActual(){ return sigmaSesion(); }
function sigmaPuede(accion){
  const s = sigmaSesion();
  return !!(s && s.permisos && s.permisos.escribir.includes(accion));
}
function sigmaPuedeLeer(tab){
  const s = sigmaSesion();
  return !!(s && s.permisos && s.permisos.leer.includes(tab));
}
function sigmaTienePagina(id){
  const s = sigmaSesion();
  return !!(s && s.permisos && s.permisos.paginas.includes(id));
}

/** Llamada al servidor (Apps Script). Devuelve "data" o lanza Error con el mensaje legible. */
async function sigmaApi(action, payload = {}){
  const ses = sigmaSesion();
  const cuerpo = {action, ...payload};
  if(action !== "login"){
    if(!ses){ sigmaIrALogin(); throw new Error("Iniciá sesión para continuar."); }
    cuerpo.token = ses.token;
  }
  let res;
  try{
    // text/plain evita el "preflight" de CORS, que Apps Script no soporta.
    res = await fetch(SIGMA_CONFIG.APPS_SCRIPT_URL, {
      method: "POST",
      headers: {"Content-Type": "text/plain;charset=utf-8"},
      body: JSON.stringify(cuerpo)
    });
  }catch(e){
    throw new Error("No hay conexión con el servidor de SIGMA. Revisá tu internet e intentá de nuevo.");
  }
  let json;
  try{ json = await res.json(); }
  catch(e){ throw new Error("El servidor de SIGMA devolvió una respuesta inesperada. Intentá de nuevo."); }

  if(!json.ok){
    if(json.codigo === "SESION" && action !== "login") sigmaCerrarSesion(true);
    const err = new Error(json.error || "Error del servidor.");
    err.codigo = json.codigo || "";
    throw err;
  }
  return json.data;
}

/* ---------------------------------------------------------------
   3. LECTURA DE DATOS — vía Apps Script (según el rol)
   Los pedidos de varias pestañas hechos casi al mismo tiempo se agrupan
   en UNA sola llamada al servidor (más rápido). Si el rol no puede ver una
   pestaña, esa lectura falla con un mensaje claro y las demás siguen.
   --------------------------------------------------------------- */

/** Parser CSV simple (se conserva por compatibilidad con código que lo use). */
function sigmaParseCSV(text){
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for(let i=0;i<text.length;i++){
    const c = text[i], next = text[i+1];
    if(inQuotes){
      if(c === '"' && next === '"'){ field+='"'; i++; }
      else if(c === '"'){ inQuotes = false; }
      else field += c;
    } else {
      if(c === '"') inQuotes = true;
      else if(c === ','){ row.push(field); field=""; }
      else if(c === '\n'){ row.push(field); rows.push(row); row=[]; field=""; }
      else if(c === '\r'){ /* skip */ }
      else field += c;
    }
  }
  if(field.length || row.length){ row.push(field); rows.push(row); }

  const headers = (rows.shift() || []).map(h => h.trim());
  return rows
    .filter(r => r.some(v => v !== ""))
    .map(r => {
      const obj = {};
      headers.forEach((h,idx) => obj[h] = (r[idx] ?? "").trim());
      return obj;
    });
}

let _lecturasPendientes = {};
let _lecturasTimer = null;

/** Trae una pestaña completa. Devuelve array de objetos {columna: valor}. */
function sigmaFetchTab(tabName){
  return new Promise((resolve, reject) => {
    (_lecturasPendientes[tabName] = _lecturasPendientes[tabName] || []).push({resolve, reject});
    if(!_lecturasTimer) _lecturasTimer = setTimeout(_sigmaEnviarLecturas, 15);
  });
}

async function _sigmaEnviarLecturas(){
  const lote = _lecturasPendientes;
  _lecturasPendientes = {};
  _lecturasTimer = null;
  const tablas = Object.keys(lote);
  try{
    const data = await sigmaApi("leer", {tablas});
    tablas.forEach(t => {
      const r = data[t];
      lote[t].forEach((p, i) => {
        if(r && r.ok) p.resolve(i === 0 ? r.filas : r.filas.map(o => ({...o})));
        else p.reject(new Error((r && r.error) || `No se pudo leer la pestaña ${t}`));
      });
    });
  }catch(e){
    tablas.forEach(t => lote[t].forEach(p => p.reject(e)));
  }
}

/* ---------------------------------------------------------------
   3b. ESCRITURA DE DATOS — Apps Script, con identidad y permisos
   Ahora se lee la respuesta: si el rol no permite la acción o falla el
   guardado, se lanza un Error (las pantallas ya muestran "No se pudo guardar").
   --------------------------------------------------------------- */
async function sigmaPost(action, payload){
  if(!sigmaPuede(action)){
    throw new Error("Tu rol no permite realizar esta acción.");
  }
  await sigmaApi(action, payload || {});
  return true;
}

/* ---------------------------------------------------------------
   3c. GUARDIA DE SESIÓN — corre apenas se carga el script, antes de
   dibujar la página. Sin sesión → login. Clave temporal → cambiar clave.
   Las páginas públicas (login) declaran window.SIGMA_PUBLICA = true antes.
   --------------------------------------------------------------- */
(function sigmaGuardia(){
  if(window.SIGMA_PUBLICA) return;
  const ses = sigmaSesion();
  if(!ses){ sigmaIrALogin(); return; }
  if(ses.debeCambiar && !window.SIGMA_CUENTA){
    location.replace(`${SIGMA_BASE_URL}cuenta.html?obligatorio=1`);
  }
})();

// Red de seguridad: si una pantalla no captura el error de un guardado rechazado
// (por ejemplo, falta de permiso), igual se le avisa a la persona.
window.addEventListener("unhandledrejection", ev => {
  const m = ev && ev.reason && ev.reason.message;
  if(m) sigmaToast(m);
});

/** Oculta o bloquea lo que el rol no puede usar. Marcas en el HTML:
 *   data-requiere="accion1,accion2"          → se oculta si no puede NINGUNA de esas acciones
 *   data-requiere-bloquear="accion1,accion2" → se deshabilita (queda visible) si no puede ninguna
 *   data-requiere-leer="Pestaña"             → se oculta si el rol no puede leer esa pestaña
 */
function sigmaAplicarPermisos(raiz){
  const base = raiz && raiz.querySelectorAll ? raiz : document;
  const alguna = lista => String(lista).split(",").map(x => x.trim()).filter(Boolean).some(a => sigmaPuede(a));
  base.querySelectorAll("[data-requiere]").forEach(el => {
    if(!alguna(el.dataset.requiere)) el.hidden = true;
  });
  base.querySelectorAll("[data-requiere-bloquear]").forEach(el => {
    if(!alguna(el.dataset.requiereBloquear)){
      el.disabled = true;
      el.title = "Tu rol no permite modificar esto";
      el.style.cursor = "not-allowed";
    }
  });
  // Fichas de equipo (194 páginas generadas): el panel de mediciones se oculta sin tocar cada archivo.
  const formMed = base.querySelector ? base.querySelector("#form-medicion") : null;
  if(formMed && !sigmaPuede("registrar_medicion")){
    const panel = formMed.closest(".panel");
    if(panel) panel.hidden = true;
  }
  base.querySelectorAll("[data-requiere-leer]").forEach(el => {
    if(!sigmaPuedeLeer(el.dataset.requiereLeer)) el.hidden = true;
  });
}

// También se aplica a lo que cada pantalla dibuje después (tablas, formularios dinámicos).
document.addEventListener("DOMContentLoaded", () => {
  sigmaAplicarPermisos(document);
  let pendiente = false;
  new MutationObserver(() => {
    if(pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; sigmaAplicarPermisos(document); });
  }).observe(document.body, {childList: true, subtree: true});
});

/* ---------------------------------------------------------------
   4. CÁLCULO DE KPIs — MTTR / MTBF / Disponibilidad
   Espera registros de Mantenimientos con estas columnas:
   Codigo_Equipo, Tipo (preventivo/predictivo/correctivo),
   Fecha_Inicio, Fecha_Fin (o Duracion_Horas), Estado
   --------------------------------------------------------------- */

function sigmaParseDate(v){
  if(!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

function sigmaHorasEntre(inicio, fin){
  const a = sigmaParseDate(inicio), b = sigmaParseDate(fin);
  if(!a || !b) return null;
  return Math.max(0, (b - a) / 36e5);
}

/** Formatea una fecha (ISO o simple) a "dd/mm/aa hh:mm" en es-AR. Devuelve "—" si está vacía. */
function sigmaFmtFechaHora(valor){
  if(!valor) return "—";
  const d = new Date(valor);
  if(isNaN(d)) return valor; // por si ya viene como fecha simple (datos viejos)
  return d.toLocaleString("es-AR", {day:"2-digit", month:"2-digit", year:"2-digit", hour:"2-digit", minute:"2-digit"});
}

/**
 * Calcula MTTR, MTBF y Disponibilidad por equipo a partir del historial
 * de mantenimientos. horizonHoras = ventana de tiempo total considerada
 * (por defecto 720h = 30 días) para el cálculo de disponibilidad.
 */
function sigmaCalcularKPIs(mantenimientos, horizonHoras = 720){
  const porEquipo = {};

  mantenimientos.forEach(m => {
    const cod = m.Codigo_Equipo;
    if(!cod) return;
    if(!porEquipo[cod]) porEquipo[cod] = {correctivos:[], todos:[]};

    // Los mantenimientos traen Fecha_Fin; las órdenes de trabajo guardan el cierre en Fecha_Cierre_Real.
    const horas = m.Duracion_Horas ? parseFloat(m.Duracion_Horas) : sigmaHorasEntre(m.Fecha_Inicio, m.Fecha_Fin || m.Fecha_Cierre_Real);
    const registro = {...m, horas: (horas != null && !isNaN(horas)) ? horas : 0};
    // Una orden todavía abierta no tiene duración real de parada: cuenta como intervención, no como falla cerrada.
    const abierta = ["pendiente", "en proceso", "suspendido"].includes(String(m.Estado || "").trim().toLowerCase());

    porEquipo[cod].todos.push(registro);
    if(!abierta && (m.Tipo || "").toLowerCase().startsWith("correc")){
      porEquipo[cod].correctivos.push(registro);
    }
  });

  const resultado = {};
  Object.entries(porEquipo).forEach(([cod, datos]) => {
    const correctivos = datos.correctivos;
    const nFallas = correctivos.length;
    const horasParoTotal = correctivos.reduce((s,r) => s + r.horas, 0);

    const mttr = nFallas ? horasParoTotal / nFallas : 0;
    const mtbf = nFallas ? Math.max(0, (horizonHoras - horasParoTotal)) / nFallas : horizonHoras;
    const disponibilidad = horizonHoras ? Math.max(0, Math.min(100, 100 * (horizonHoras - horasParoTotal) / horizonHoras)) : 100;

    resultado[cod] = {
      codigo: cod,
      intervenciones: datos.todos.length,
      fallas: nFallas,
      mttr: +mttr.toFixed(2),
      mtbf: +mtbf.toFixed(2),
      disponibilidad: +disponibilidad.toFixed(1)
    };
  });
  return resultado;
}

function sigmaConteoPorTipo(mantenimientos){
  const conteo = {preventivo:0, predictivo:0, correctivo:0, otro:0};
  mantenimientos.forEach(m => {
    const t = (m.Tipo || "").toLowerCase();
    if(t.startsWith("prev")) conteo.preventivo++;
    else if(t.startsWith("pred")) conteo.predictivo++;
    else if(t.startsWith("correc")) conteo.correctivo++;
    else conteo.otro++;
  });
  return conteo;
}

/** Top N equipos por cantidad de intervenciones, con % acumulado (Pareto) */
function sigmaPareto(kpisPorEquipo, topN = 10){
  const arr = Object.values(kpisPorEquipo)
    .sort((a,b) => b.intervenciones - a.intervenciones)
    .slice(0, topN);
  const total = Object.values(kpisPorEquipo).reduce((s,k) => s + k.intervenciones, 0) || 1;
  let acumulado = 0;
  return arr.map(k => {
    acumulado += k.intervenciones;
    return {...k, pctAcumulado: +(100 * acumulado / total).toFixed(1)};
  });
}

/* ---------------------------------------------------------------
   4b. PARADAS DE PROCESO — agrupación por área y helpers de fecha
   Compartido entre Análisis (carga/edición) y el Dashboard (lectura).
   --------------------------------------------------------------- */

const SIGMA_GRUPOS_PARADA = [
  { label: 'Mecánica', miembros: ['mecanico','trapiche','canchon'] }
];

function sigmaNormalizarTexto(s){
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
}

/** Devuelve el área agrupada de una causa de parada (ej: "Trapiche" → "Mecánica"). */
function sigmaAreaParada(causa){
  const norm = sigmaNormalizarTexto(causa);
  for(const g of SIGMA_GRUPOS_PARADA){ if(g.miembros.includes(norm)) return g.label; }
  return causa;
}

/** Rango [inicio, fin] (Date) de un mes dado en formato "YYYY-MM". */
function sigmaRangoMes(mesStr){
  const [y,m] = mesStr.split('-').map(Number);
  const inicio = new Date(y, m-1, 1, 0,0,0);
  const fin = new Date(y, m, 0, 23,59,59);
  return {inicio, fin};
}

/** "YYYY-MM" del mes actual. */
function sigmaMesActual(){
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}

/** Normaliza una fecha de texto a "AAAA-MM-DD". Acepta AAAA-MM-DD y D/M/AAAA
    (por si alguien escribe la fecha a mano en el Sheet). Devuelve "" si no la entiende. */
function sigmaFechaAISO(texto){
  const s = String(texto ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if(m) return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if(m) return `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}`;
  return "";
}

/** Campaña en curso. Sale de la pestaña "Campañas" (fila con Estado = Activa), que se
    administra desde la pantalla Campañas. Si esa pestaña todavía no existe (antes del primer
    cierre), se usa la configuración fija de SIGMA_CONFIG, así nada cambia hasta que se use. */
async function sigmaCampanaActiva(){
  try{
    const filas = await sigmaFetchTab("Campañas");
    const act = filas.filter(f => f.Estado === "Activa").pop();
    const inicio = act ? sigmaFechaAISO(act.Fecha_Inicio) : "";
    const dias = act ? parseInt(act.Dias_Previstos, 10) : NaN;
    if(act && inicio && dias > 0){
      return {nombre: act.Nombre || "Campaña", inicio, dias, id: act.Campaña_Id || "", desdeHoja: true};
    }
  }catch(e){ /* pestaña inexistente o sin permiso: se usa la configuración fija */ }
  return {nombre: "Zafra " + SIGMA_CONFIG.ZAFRA_INICIO.slice(0,4), inicio: SIGMA_CONFIG.ZAFRA_INICIO,
          dias: SIGMA_CONFIG.ZAFRA_DIAS_TOTALES, id: "", desdeHoja: false};
}

/* ---------------------------------------------------------------
   5. UI HELPERS
   --------------------------------------------------------------- */

function sigmaBadge(tipo, valor){
  if(!valor) return "";
  const clase = valor.toLowerCase().replace(/\s+/g,"-").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
  return `<span class="badge badge-${clase}">${valor}</span>`;
}

function sigmaToast(msg){
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/** Barra de navegación compartida (sidebar). activePage: "dashboard"|"ordenes"|"equipos"|"qr"|"informes"|"alta"|"gestion"|"analisis"|"repuestos"|"novedades"|"calculo_bombas"|"usuarios"|"cuenta"|"mis_equipos"|"observaciones"|"campanas"|"inspecciones" */
function sigmaRenderNav(activePage, basePath = ""){
  sigmaSetFavicon(basePath);

  // Guardia de página: si el rol no tiene acceso a esta pantalla, vuelve al Dashboard.
  const sesion = sigmaSesion();
  const paginasLibres = ["cuenta"];
  // "calculo_bombas" usa el permiso de pantalla "bombas" que ya existe en Code.gs (así los roles no cambian).
  const permisoPagina = activePage === "calculo_bombas" ? "bombas" : activePage;
  if(sesion && !paginasLibres.includes(activePage) && !sigmaTienePagina(permisoPagina)){
    // Un operario que abre la ficha de un equipo (p. ej. escaneando su QR) va a "Mis equipos" con ese equipo.
    if(sesion.rol === "operario" && activePage === "equipos" && typeof CODIGO_EQUIPO !== "undefined"){
      location.replace(`${SIGMA_BASE_URL}mis_equipos.html?equipo=${encodeURIComponent(CODIGO_EQUIPO)}`);
    } else {
      location.replace(sigmaInicioURL());
    }
  }

  const iconos = {
    dashboard: '<svg viewBox="0 0 24 24"><path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l3.4-4.4"/><circle cx="12" cy="15" r="1.1" fill="currentColor" stroke="none"/></svg>',
    equipos: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="6" rx="1.6"/><rect x="3" y="14" width="18" height="6" rx="1.6"/><circle cx="7.2" cy="7" r=".9" fill="currentColor" stroke="none"/><circle cx="7.2" cy="17" r=".9" fill="currentColor" stroke="none"/></svg>',
    qr: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14.5" y="14.5" width="2.6" height="2.6" rx=".5"/><rect x="19" y="14.5" width="2" height="2" rx=".4"/><rect x="14.5" y="19" width="2" height="2" rx=".4"/><rect x="18" y="18" width="3" height="3" rx=".5"/></svg>',
    ordenes: '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v3h6V3"/><path d="M8.5 13.4l2 2 4-4.4"/></svg>',
    informes: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z"/><path d="M14 2v6h6"/><path d="M8 17l2.3-2.8 2 1.8L16 12"/></svg>',
    analisis: '<svg viewBox="0 0 24 24"><rect x="4" y="12" width="3.2" height="8" rx="1"/><rect x="10.4" y="7" width="3.2" height="13" rx="1"/><rect x="16.8" y="3" width="3.2" height="17" rx="1"/></svg>',
    repuestos: '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>',
    alta: '<svg viewBox="0 0 24 24"><path d="M12 2 3 7v10l9 5 9-5V7z"/><path d="M12 9v6M9 12h6"/></svg>',
    gestion: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.3"/><path d="M12 3v2.4M12 18.6V21M21 12h-2.4M5.4 12H3M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7M18.4 18.4l-1.7-1.7M7.3 7.3 5.6 5.6"/></svg>',
    novedades: '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
    calculo_bombas: '<svg viewBox="0 0 24 24"><path d="M4 4v16h16"/><path d="M7 7.5c5 0 8.5 2 11 7.5"/><path d="M7 16c4-.3 8-2 11-8"/></svg>',
    mis_equipos: '<svg viewBox="0 0 24 24"><rect x="4" y="3" width="16" height="18" rx="2.2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    observaciones: '<svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h7M8.5 14h4"/></svg>',
    usuarios: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 4.6a3.3 3.3 0 0 1 0 6.4M18 14.2c2 .7 3.4 2.6 3.4 5.3"/></svg>',
    inspecciones: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 12 8 8.2"/><path d="M12 12l3.4-1.2"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/><path d="M12 3.5V5M20.5 12H19M12 20.5V19M3.5 12H5"/></svg>',
    campanas: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M9 15.2l2.2 2.2 4-4.4"/></svg>'
  };

  // Menú agrupado por tipo de tarea. Cada grupo solo se muestra si el rol tiene al menos una pantalla en él.
  const grupos = [
    {titulo:"Inicio", links:[
      {id:"mis_equipos", href:`${basePath}mis_equipos.html`, label:"Mis equipos"},
      {id:"dashboard", href:`${basePath}dashboard.html`, label:"Dashboard"},
      {id:"novedades", href:`${basePath}novedades.html`, label:"Novedades"}]},
    {titulo:"Equipos", links:[
      {id:"equipos", href:`${basePath}equipos/index.html`, label:"Equipos"},
      {id:"alta", href:`${basePath}alta_nuevo_equipo.html`, label:"Alta de equipo"},
      {id:"qr", href:`${basePath}equipos/qr_codigos.html`, label:"Códigos QR"}]},
    {titulo:"Trabajo diario", links:[
      {id:"ordenes", href:`${basePath}ordenes.html`, label:"Órdenes de trabajo"},
      {id:"informes", href:`${basePath}informes.html`, label:"Informes"},
      {id:"inspecciones", href:`${basePath}inspecciones.html`, label:"Inspección de bombas"},
      {id:"observaciones", href:`${basePath}observaciones.html`, label:"Observaciones"},
      {id:"gestion", href:`${basePath}gestion_hojas.html`, label:"Tareas de gestión"}]},
    {titulo:"Repuestos", links:[
      {id:"repuestos", href:`${basePath}repuestos.html`, label:"Repuestos"}]},
    {titulo:"Análisis", links:[
      {id:"analisis", href:`${basePath}analisis.html`, label:"Análisis"},
      {id:"calculo_bombas", perm:"bombas", href:`${basePath}calculo_bombas.html`, label:"Cálculo de bombas"},
      {id:"campanas", href:`${basePath}campanas.html`, label:"Campañas"}]},
    {titulo:"Administración", links:[
      {id:"usuarios", href:`${basePath}usuarios.html`, label:"Usuarios"}]}
  ];
  const linksHtml = grupos.map(g => {
    const visibles = g.links.filter(l => !sesion || sigmaTienePagina(l.perm || l.id));
    if(!visibles.length) return "";
    return `<div class="nav-grupo">${g.titulo}</div>` + visibles.map(l =>
      `<a class="nav-link${l.id===activePage?" active":""}" href="${l.href}">${iconos[l.id]}${l.label}</a>`
    ).join("");
  }).join("");

  return `
  <nav class="sigma-nav">
    <div class="brand">
      <img src="${basePath}assets/isotipo-v3.svg" alt="" width="30" height="30">
      Sigma
    </div>
    <div class="links">${linksHtml}</div>
    ${sesion ? `
    <div class="nav-user">
      <div class="nav-user-nombre">${sigmaEsc(sesion.nombre || sesion.usuario)}</div>
      <div class="nav-user-rol">${sigmaEsc(sesion.rolNombre || sesion.rol)}</div>
      <div class="nav-user-acciones">
        <a href="${basePath}cuenta.html">Mi cuenta</a>
        <a href="#" onclick="sigmaCerrarSesion();return false;">Cerrar sesión</a>
      </div>
    </div>` : ""}
  </nav>`;
}

/** Escapa texto para insertarlo en HTML. */
function sigmaEsc(t){
  return String(t ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
}

/** Inserta el favicon (una sola vez) usando el isotipo, respetando la profundidad de carpeta de cada página. */
function sigmaSetFavicon(basePath = ""){
  if(document.querySelector('link[rel="icon"]')) return;
  const link = document.createElement("link");
  link.rel = "icon";
  link.type = "image/svg+xml";
  link.href = `${basePath}assets/isotipo-v3.svg`;
  document.head.appendChild(link);
}

/** Convierte una grilla de <img> en galería: click abre la imagen a tamaño completo en nueva pestaña */
function sigmaInitGallery(containerSelector){
  document.querySelectorAll(`${containerSelector} img`).forEach(img => {
    img.addEventListener("click", () => {
      const full = img.dataset.full || img.src;
      window.open(full, "_blank", "noopener");
    });
  });
}

/**
 * Sube una imagen a Drive vía Apps Script (acción "subir_imagen") y agrega
 * su fila a la pestaña Imagenes. Como la escritura usa no-cors, no se puede
 * leer la URL definitiva de Drive en el momento — por eso esta función
 * devuelve además una URL local (object URL) para mostrar la foto al
 * instante; la URL real de Drive queda guardada en la pestaña Imagenes y
 * aparece la próxima vez que se recarguen los datos.
 */
async function sigmaSubirImagen(file, campos = {}){
  if(file.size > 12*1024*1024) throw new Error("La foto es demasiado grande (máximo 12 MB). Sacala con menor resolución o recortala.");
  if(file.type && !/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Solo se aceptan fotos JPG, PNG o WEBP.");
  const base64 = await new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(lector.result.split(",")[1]);
    lector.onerror = () => reject(new Error("No se pudo leer el archivo"));
    lector.readAsDataURL(file);
  });

  await sigmaPost("subir_imagen", {
    ...campos,
    NombreArchivo: file.name,
    MimeType: file.type || "image/jpeg",
    DatosBase64: base64
  });

  return URL.createObjectURL(file); // vista previa local inmediata
}

function sigmaDebounce(fn, wait = 250){
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), wait); };
}

/* === INICIO_MAPA_EQUIPO_CARPETA (autogenerado por equipos/generar_equipos.py — no editar a mano) === */
const SIGMA_EQUIPO_CARPETA = {
  "BV-CA-B001": "lote1",
  "BV-CA-B002": "lote1",
  "BV-CA-B003": "lote1",
  "BV-CA-B004": "lote1",
  "BV-CA-B005": "lote1",
  "BV-CA-B006": "lote1",
  "BV-CA-B007": "lote1",
  "BV-CA-B008": "lote1",
  "BV-CA-B009": "lote1",
  "BV-CA-B010": "lote1",
  "BV-CA-B011": "lote1",
  "BV-CA-B012": "lote1",
  "BV-CA-B013": "lote1",
  "BV-CA-B014": "lote1",
  "BV-CA-B015": "lote1",
  "BV-CA-B016": "lote1",
  "BV-CA-B017": "lote1",
  "BV-CA-B018": "lote1",
  "BV-CA-B019": "lote1",
  "BV-CA-B020": "lote1",
  "BV-CA-B021": "lote1",
  "BV-CA-B022": "lote1",
  "BV-CA-B023": "lote1",
  "BV-CA-B024": "lote1",
  "BV-CA-CP001": "lote1",
  "BV-CA-GU001": "lote1",
  "BV-CA-TU001": "lote1",
  "BV-CA-TU002": "lote1",
  "BV-CA-TU003": "lote1",
  "BV-CA-TU004": "lote1",
  "BV-CN-B001": "lote1",
  "BV-CN-CU001": "lote1",
  "BV-CN-R001": "lote1",
  "BV-CN-RO001": "lote1",
  "BV-CN-RO002": "lote1",
  "BV-CN-TC001": "lote1",
  "BV-CN-TC002": "lote1",
  "BV-CN-TU001": "lote1",
  "BV-CN-TU002": "lote1",
  "BV-CN-TU003": "lote1",
  "BV-EF-CP001": "lote1",
  "BV-FA-AC001": "lote1",
  "BV-FA-AD001": "lote1",
  "BV-FA-AG001": "lote1",
  "BV-FA-AG002": "lote1",
  "BV-FA-B001": "lote1",
  "BV-FA-B002": "lote1",
  "BV-FA-B003": "lote1",
  "BV-FA-B004": "lote1",
  "BV-FA-B005": "lote1",
  "BV-FA-B006": "lote1",
  "BV-FA-B007": "lote1",
  "BV-FA-B008": "lote1",
  "BV-FA-B009": "lote1",
  "BV-FA-B010": "lote1",
  "BV-FA-B011": "lote1",
  "BV-FA-B012": "lote1",
  "BV-FA-B013": "lote1",
  "BV-FA-B014": "lote1",
  "BV-FA-B015": "lote1",
  "BV-FA-B016": "lote1",
  "BV-FA-B017": "lote1",
  "BV-FA-B018": "lote1",
  "BV-FA-B019": "lote1",
  "BV-FA-B020": "lote1",
  "BV-FA-B021": "lote2",
  "BV-FA-B022": "lote2",
  "BV-FA-B023": "lote2",
  "BV-FA-B024": "lote2",
  "BV-FA-B025": "lote2",
  "BV-FA-B026": "lote2",
  "BV-FA-B032": "lote2",
  "BV-FA-B033": "lote2",
  "BV-FA-B034": "lote2",
  "BV-FA-B035": "lote2",
  "BV-FA-B036": "lote2",
  "BV-FA-B037": "lote2",
  "BV-FA-B038": "lote2",
  "BV-FA-B039": "lote2",
  "BV-FA-B040": "lote2",
  "BV-FA-B041": "lote2",
  "BV-FA-B042": "lote2",
  "BV-FA-B043": "lote2",
  "BV-FA-B044": "lote2",
  "BV-FA-B045": "lote2",
  "BV-FA-B046": "lote2",
  "BV-FA-B047": "lote2",
  "BV-FA-B048": "lote2",
  "BV-FA-B049": "lote2",
  "BV-FA-B050": "lote2",
  "BV-FA-B051": "lote2",
  "BV-FA-B052": "lote2",
  "BV-FA-B053": "lote2",
  "BV-FA-B054": "lote2",
  "BV-FA-B055": "lote2",
  "BV-FA-B056": "lote2",
  "BV-FA-B057": "lote2",
  "BV-FA-B058": "lote2",
  "BV-FA-B059": "lote2",
  "BV-FA-B060": "lote2",
  "BV-FA-B061": "lote2",
  "BV-FA-B062": "lote2",
  "BV-FA-B063": "lote2",
  "BV-FA-B064": "lote2",
  "BV-FA-B065": "lote2",
  "BV-FA-B066": "lote2",
  "BV-FA-B067": "lote2",
  "BV-FA-B068": "lote2",
  "BV-FA-B069": "lote2",
  "BV-FA-B070": "lote2",
  "BV-FA-B071": "lote2",
  "BV-FA-BV001": "lote2",
  "BV-FA-BV002": "lote2",
  "BV-FA-BV003": "lote2",
  "BV-FA-BV004": "lote2",
  "BV-FA-BV005": "lote2",
  "BV-FA-BV006": "lote2",
  "BV-FA-BV007": "lote2",
  "BV-FA-CF001": "lote2",
  "BV-FA-CF002": "lote2",
  "BV-FA-CF003": "lote2",
  "BV-FA-CF004": "lote2",
  "BV-FA-CF005": "lote2",
  "BV-FA-CF006": "lote2",
  "BV-FA-CF007": "lote2",
  "BV-FA-CF008": "lote2",
  "BV-FA-CF009": "lote2",
  "BV-FA-CF010": "lote2",
  "BV-FA-CF011": "lote2",
  "BV-FA-CF012": "lote2",
  "BV-FA-CP001": "lote3",
  "BV-FA-CP002": "lote3",
  "BV-FA-CP003": "lote3",
  "BV-FA-CP004": "lote3",
  "BV-FA-CP005": "lote3",
  "BV-FA-CT001": "lote3",
  "BV-FA-CZ001": "lote3",
  "BV-FA-EC001": "lote3",
  "BV-FA-EL001": "lote3",
  "BV-FA-EL002": "lote3",
  "BV-FA-EL003": "lote3",
  "BV-FA-FL001": "lote3",
  "BV-FA-FL002": "lote3",
  "BV-FA-GB001": "lote3",
  "BV-FA-GU001": "lote3",
  "BV-FA-HO001": "lote3",
  "BV-FA-MV001": "lote3",
  "BV-FA-MX001": "lote3",
  "BV-FA-MZ001": "lote3",
  "BV-FA-PA001": "lote3",
  "BV-FA-R001": "lote3",
  "BV-FA-R002": "lote3",
  "BV-FA-SC001": "lote3",
  "BV-FA-SM001": "lote3",
  "BV-GE-AE001": "lote3",
  "BV-GE-HR001": "lote3",
  "BV-GE-VR001": "lote3",
  "BV-TL-AM001": "lote3",
  "BV-TL-AM002": "lote3",
  "BV-TL-SI001": "lote3",
  "BV-TR-B001": "lote3",
  "BV-TR-B002": "lote3",
  "BV-TR-B003": "lote3",
  "BV-TR-B004": "lote3",
  "BV-TR-B005": "lote3",
  "BV-TR-B006": "lote3",
  "BV-TR-B007": "lote3",
  "BV-TR-B008": "lote3",
  "BV-TR-B009": "lote3",
  "BV-TR-B010": "lote3",
  "BV-TR-BL001": "lote3",
  "BV-TR-BL002": "lote3",
  "BV-TR-CL001": "lote3",
  "BV-TR-R001": "lote3",
  "BV-TR-R002": "lote3",
  "BV-TR-R003": "lote3",
  "BV-TR-R004": "lote3",
  "BV-TR-R005": "lote3",
  "BV-TR-R006": "lote3",
  "BV-TR-R007": "lote3",
  "BV-TR-R008": "lote3",
  "BV-TR-R009": "lote3",
  "BV-TR-RG001": "lote3",
  "BV-TR-RG002": "lote3",
  "BV-TR-TU001": "lote3",
  "BV-TR-TU002": "lote3",
  "BV-TR-TU003": "lote3",
  "BV-TR-TU004": "lote3",
  "BV-TR-TU005": "lote3",
  "BV-US-B001": "lote3",
  "BV-US-B002": "lote3",
  "BV-US-TU001": "lote3",
  "BV-US-TU002": "lote3",
  "BV-US-TU003": "lote3"
};
/* === FIN_MAPA_EQUIPO_CARPETA === */

/**
 * Devuelve la ruta de la ficha de un equipo RELATIVA a la carpeta equipos/
 * (ej: "lote2/BV-CA-B001.html"). Las 194+ páginas de equipo están repartidas
 * en subcarpetas (lote1/lote2/lote3) para no pasar el límite de archivos
 * por subida de GitHub — este helper evita tener que saber a mano en qué
 * carpeta vive cada una.
 */
function sigmaRutaEquipo(codigo){
  const carpeta = SIGMA_EQUIPO_CARPETA[codigo];
  return carpeta ? `${carpeta}/${codigo}.html` : `${codigo}.html`;
}

/* ============================================================
   Helpers de estilo para gráficos (Chart.js) — misma paleta violeta/
   teal/rosa del tema oscuro, con buen contraste sobre fondo oscuro.
   Usados por dashboard.html, analisis.html y las fichas de equipo.
   ============================================================ */
const SIGMA_CHART_PALETTE = ["#8b6cf2","#22d3c9","#ff6fa8","#b39ffb","#5cf0bd","#ffc35e","#6f4fe0","#7fe0da"];

/** Ejes (ticks + grilla) con buen contraste sobre el fondo oscuro de SIGMA. */
function sigmaChartAxis(){
  return { ticks:{ color:"#a79fc9" }, grid:{ color:"rgba(255,255,255,.06)" } };
}

/** Leyenda con buen contraste sobre el fondo oscuro de SIGMA. */
function sigmaChartLegend(extra){
  return { labels: Object.assign({ color:"#f3f0ff", font:{family:"Inter"} }, extra || {}) };
}

/** Degradé vertical semi-transparente para el relleno de gráficos de área/línea
    (línea sólida arriba, se desvanece hacia abajo — como el estilo de referencia). */
function sigmaAreaGradient(ctx, chartArea, colorHex){
  if(!chartArea) return colorHex;
  const g = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
  g.addColorStop(0, colorHex + "66");
  g.addColorStop(1, colorHex + "00");
  return g;
}

/** Degradé vertical para barras (color sólido abajo → tono claro arriba),
    para usar junto con borderRadius y así lograr el look tipo ecualizador. */
function sigmaBarGradient(ctx, chartArea, colorFrom, colorTo){
  if(!chartArea) return colorFrom;
  const g = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top);
  g.addColorStop(0, colorFrom);
  g.addColorStop(1, colorTo || "#b39ffb");
  return g;
}