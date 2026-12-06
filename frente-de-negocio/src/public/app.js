const state = {
  tab: 'marketing',
  mktSub: 'panoramica',
  contSub: 'copiloto',
  ecoSub: 'cotizador',
  indSub: 'tablero',
  indFiltro: 'todos',
  ecoPaso: 1,
  rol: 'visitante',
  campana: null,
  recortePct: 20,
  segmentoMkt: 'todos',
  palancaMkt: 'aversion_perdida_sla',
  campanaSelId: 'WA-LANZ01',
  gatilloSelIdx: 0,
  kbFiltro: '',
  catFiltro: '',
  invFiltro: 'TODOS',
  cotSegmento: 'taller',
  cotSku: 'FI-602',
  cotCant: 25,
  cotMayorista: true,
  cotRegistrado: true,
  cotMetodoPago: 'contra_entrega',
  cotSyncSupabase: true,
  health: null,
  sbProdQuery: '',
  sbProdBuscado: false,
  marketing: null,
  contenidos: null,
  catalogo: null,
  inv01: null,
  solicitudes: null,
  makeLogs: null,
  indicadores: null,
  rfm: null,
  iaResultado: null,
  pqrEval: null,
  ataquesRes: null,
  pruebasPrecio: null,
  cotizacionRes: null,
  csvRes: null,
}

const cop = (n) => `$ ${Math.round(Number(n) || 0).toLocaleString('es-CO')}`
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

const ICONS = {
  chart: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>',
  bolt: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
  target: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>',
  brain: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-1.04Z"/><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-1.04Z"/></svg>',
  shield: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  spark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3l1.9 5.8L20 10l-6.1 1.2L12 17l-1.9-5.8L4 10l6.1-1.2L12 3z"/></svg>',
  book: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  bag: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/></svg>',
  box: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>',
  lock: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  db: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>',
  upload: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>',
}

function showToast(msg) {
  const root = document.getElementById('toast-root')
  if (!root) return
  root.innerHTML = ''
  const el = document.createElement('div')
  el.className = 'toast'
  el.textContent = msg
  root.appendChild(el)
  setTimeout(() => el.remove(), 3000)
}

function openModal(titulo, html) {
  document.getElementById('modal-title').textContent = titulo
  document.getElementById('modal-body').innerHTML = html
  document.getElementById('modal-root').classList.remove('hidden')
}

function closeModal() {
  document.getElementById('modal-root').classList.add('hidden')
}

document.getElementById('modal-close')?.addEventListener('click', closeModal)
document.getElementById('modal-root')?.addEventListener('click', (e) => {
  if (e.target.id === 'modal-root') closeModal()
})

function capturarCampanaDeUrl() {
  const qs = new URLSearchParams(window.location.search)
  const c = qs.get('c') || qs.get('cmp')
  if (c && /^[A-Za-z0-9_-]{1,40}$/.test(c)) {
    sessionStorage.setItem('carsystem.c8.campana', c)
  }
  state.campana = sessionStorage.getItem('carsystem.c8.campana')
  const badge = document.getElementById('badge-campana')
  const mob = document.getElementById('mobile-camp-pill')
  const waBtn = document.getElementById('social-whatsapp')
  if (badge) badge.textContent = state.campana ? `?c=${state.campana}` : 'Sin ?c='
  if (mob) mob.textContent = state.campana ? `?c=${state.campana}` : '?c=—'
  if (waBtn) {
    const msg = state.campana
      ? `Hola Carsystem Repuestos (campaña ${state.campana}), quiero cotizar un repuesto.`
      : 'Hola Carsystem Repuestos, quiero cotizar un repuesto.'
    waBtn.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`
  }
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: {
      'content-type': 'application/json',
      'x-rol': state.rol,
      ...(opts.headers || {}),
    },
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, ok: res.ok, data }
}

async function cargarRfmSiCorresponde() {
  if (state.rol === 'gerencia') {
    state.rfm = await api('/api/rfm/cartera')
  } else if (state.tab === 'rfm') {
    state.rfm = await api('/api/rfm/cartera')
  } else {
    state.rfm = {
      ok: false,
      status: 403,
      data: { error: 'acceso_denegado: la cartera RFM solo la ve gerencia.' },
    }
  }
}

function sincronizarIndicadoresChrome() {
  const rfmDot = document.getElementById('rfm-state-dot')
  const rfmIco = document.getElementById('rfm-lock-ico')
  const unlocked = state.rol === 'gerencia'
  if (rfmDot) {
    rfmDot.className = `rail-dot ${unlocked ? 'unlocked' : 'locked'}`
    rfmDot.title = unlocked ? 'Desbloqueado para Gerencia' : 'Exclusivo Gerencia'
  }
  if (rfmIco) {
    rfmIco.innerHTML = unlocked
      ? '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>'
      : '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
  }
  const s1 = document.getElementById('select-rol')
  const s2 = document.getElementById('select-rol-mobile')
  if (s1) s1.value = state.rol
  if (s2) s2.value = state.rol
}

async function cargarTodo() {
  const [h, m, c, cat, inv, sol, mk, ind] = await Promise.all([
    api('/api/health'),
    api(`/api/marketing/panel?recorte=${state.recortePct}&segmento=${encodeURIComponent(state.segmentoMkt)}&palanca=${encodeURIComponent(state.palancaMkt)}`),
    api('/api/contenidos/resumen'),
    api('/api/catalogo'),
    api('/api/ecommerce/inventario-inv01'),
    api('/api/solicitudes'),
    api('/api/make/logs'),
    api('/api/indicadores'),
  ])
  state.health = h.data
  state.marketing = m.data
  state.contenidos = c.data
  state.catalogo = cat.data
  state.inv01 = inv.data
  state.solicitudes = sol.data
  state.makeLogs = mk.data
  state.indicadores = ind.data
  await cargarRfmSiCorresponde()
  sincronizarIndicadoresChrome()

  const sb = h.data?.supabase
  const sbSpan = document.querySelector('#badge-supabase span')
  const sbFooter = document.getElementById('footer-sb-status')
  if (sb && sbSpan) {
    sbSpan.textContent = sb.ultima_sincronizacion ? `Supabase · ${sb.ref}` : `Supabase · ${sb.ref}`
  }
  if (sb && sbFooter) {
    sbFooter.textContent = `Supabase: ${sb.ref} (${sb.ultima_sincronizacion ? 'Live' : 'Local'})`
  }

  const cfg = mk.data?.config
  const jSpan = document.querySelector('#badge-jurado span')
  const jDot = document.querySelector('#badge-jurado .dot')
  const jFooter = document.getElementById('footer-sla-status')
  if (cfg) {
    const txt = cfg.modo_jurado_2min ? 'Make SLA: 2 min (Jurado)' : 'Make SLA: 120 min (Prod.)'
    if (jSpan) jSpan.textContent = txt
    if (jDot) jDot.className = `dot ${cfg.modo_jurado_2min ? 'warn' : 'ok'}`
    if (jFooter) jFooter.textContent = txt
  }
  render()
}

/* ==================== 1. MARKETING & PSICOLOGÍA ==================== */

function renderSvgArcoRoas(roasActual, roasSim) {
  const pct = Math.min(1, roasSim / 5)
  const r = 42
  const c = Math.PI * r
  const dash = Math.round(pct * c)
  return `
    <svg viewBox="0 0 110 66" width="110" height="66" aria-hidden="true">
      <path d="M 13 56 A 42 42 0 0 1 97 56" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="9" stroke-linecap="round"/>
      <path d="M 13 56 A 42 42 0 0 1 97 56" fill="none" stroke="#22c55e" stroke-width="9" stroke-linecap="round" stroke-dasharray="${dash} ${c}"/>
      <text x="55" y="46" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">${roasSim}x</text>
      <text x="55" y="60" text-anchor="middle" font-size="8.5" fill="#9ca3af">vs ${roasActual}x base</text>
    </svg>
  `
}

function renderSvgMatrizRoasCpa(m) {
  const pagas = m.campanas.filter((c) => c.inversion_cop > 0)
  const W = 540
  const H = 265
  const pad = { l: 48, r: 20, t: 22, b: 38 }
  const pw = W - pad.l - pad.r
  const ph = H - pad.t - pad.b

  const maxCpa = Math.max(m.umbrales.costo_max_por_venta_cop * 1.35, ...pagas.map((c) => c.costo_por_venta_cop), 720000)
  const maxRoas = Math.max(m.umbrales.roas_umbral_minimo * 1.5, ...pagas.map((c) => Math.max(c.roas || 0, c.escenario_recorte.roas || 0)), 6.2)

  const xOf = (cpa) => pad.l + Math.min(1, Math.max(0, cpa / maxCpa)) * pw
  const yOf = (roas) => pad.t + ph - Math.min(1, Math.max(0, (roas || 0) / maxRoas)) * ph

  const xUmbral = xOf(m.umbrales.costo_max_por_venta_cop)
  const yUmbral = yOf(m.umbrales.roas_umbral_minimo)

  const colocados = []
  const circulosSvg = []
  const etiquetasSvg = []

  pagas.forEach((c) => {
    const x1 = xOf(c.costo_por_venta_cop)
    const y1 = yOf(c.roas)
    const x2 = xOf(c.escenario_recorte.costo_por_venta_cop)
    const y2 = yOf(c.escenario_recorte.roas)
    const sel = state.campanaSelId === c.campana_id
    const color = c.roas_bajo_umbral ? '#be123c' : '#127147'
    const radio = Math.max(9, Math.min(17, 8 + Math.round((c.valor_ventas_cop || 0) / 300000)))

    let lx = x1
    let ly = y1 - radio - 6
    let anchor = 'middle'
    const chocaArriba = colocados.some((p) => Math.abs(p.x - lx) < 108 && Math.abs(p.y - ly) < 18)
    if (chocaArriba) {
      ly = y1 + radio + 14
      const chocaAbajo = colocados.some((p) => Math.abs(p.x - lx) < 108 && Math.abs(p.y - ly) < 18)
      if (chocaAbajo) {
        lx = x1 + radio + 8
        ly = y1 + 4
        anchor = 'start'
      }
    }
    colocados.push({ x: lx, y: ly })

    circulosSvg.push(`
      <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1d4ed8" stroke-width="1.5" stroke-dasharray="3 2" />
      <circle cx="${x2}" cy="${y2}" r="4" fill="#1d4ed8" opacity="0.85" />
      <g class="bubble-hit" data-camp-id="${esc(c.campana_id)}">
        <circle cx="${x1}" cy="${y1}" r="${radio}" fill="${color}" fill-opacity="0.88" stroke="${sel ? '#111318' : '#fff'}" stroke-width="${sel ? 3 : 1.5}" />
      </g>
    `)
    etiquetasSvg.push(`
      <text class="bubble-hit" data-camp-id="${esc(c.campana_id)}" x="${lx}" y="${ly}" text-anchor="${anchor}" font-size="9.8" font-weight="800" fill="#111318" style="paint-order:stroke;stroke:#fafaf8;stroke-width:4px;stroke-linejoin:round">${esc(c.campana_id)} (${c.roas}x)</text>
    `)
  })

  return `
    <svg viewBox="0 0 ${W} ${H}" class="svg-chart" role="img" aria-label="Matriz ROAS vs Costo por Venta">
      <rect x="${pad.l}" y="${pad.t}" width="${Math.max(0, xUmbral - pad.l)}" height="${Math.max(0, yUmbral - pad.t)}" fill="#e6f6ee" opacity="0.65" />
      <rect x="${xUmbral}" y="${yUmbral}" width="${Math.max(0, pad.l + pw - xUmbral)}" height="${Math.max(0, pad.t + ph - yUmbral)}" fill="#ffe8ee" opacity="0.65" />

      <text x="${pad.l + 8}" y="${pad.t + 14}" font-size="9" font-weight="800" fill="#127147">ESCALAR</text>
      <text x="${pad.l + pw - 6}" y="${yUmbral + 14}" text-anchor="end" font-size="9" font-weight="800" fill="#be123c">ALERTA MAKE</text>

      <line x1="${xUmbral}" y1="${pad.t}" x2="${xUmbral}" y2="${pad.t + ph}" stroke="#9a5b00" stroke-dasharray="4 4" stroke-width="1.3" />
      <text x="${xUmbral + 5}" y="${pad.t + ph - 7}" font-size="9" font-weight="700" fill="#9a5b00" style="paint-order:stroke;stroke:#fafaf8;stroke-width:3px">CPA máx ${cop(m.umbrales.costo_max_por_venta_cop)}</text>

      <line x1="${pad.l}" y1="${yUmbral}" x2="${pad.l + pw}" y2="${yUmbral}" stroke="#be123c" stroke-dasharray="4 4" stroke-width="1.3" />
      <text x="${pad.l + pw - 6}" y="${yUmbral - 5}" text-anchor="end" font-size="9" font-weight="700" fill="#be123c" style="paint-order:stroke;stroke:#fafaf8;stroke-width:3px">Umbral ${m.umbrales.roas_umbral_minimo}x</text>

      <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + ph}" stroke="#666d78" stroke-width="1.1" />
      <line x1="${pad.l}" y1="${pad.t + ph}" x2="${pad.l + pw}" y2="${pad.t + ph}" stroke="#666d78" stroke-width="1.1" />
      <text x="${pad.l + pw / 2}" y="${H - 9}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#363c46">CPA (COP) → menor es mejor</text>
      <text x="13" y="${pad.t + ph / 2}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#363c46" transform="rotate(-90 13 ${pad.t + ph / 2})">ROAS (x) ↑</text>

      ${circulosSvg.join('')}
      ${etiquetasSvg.join('')}
    </svg>
  `
}

function renderMarketing() {
  const m = state.marketing
  if (!m) return '<div class="panel">Cargando estudio de marketing…</div>'
  const r = m.resumen_pauta
  const sim = m.simulacion_recorte
  const psi = m.psicologia_consumidor
  const maxAlcance = Math.max(1, m.embudo.alcance)
  const seleccionada = m.campanas.find((c) => c.campana_id === state.campanaSelId) || m.campanas[0]
  const gatillos = psi.rendimiento_por_gatillo || []
  const maxAlcanceGatillo = Math.max(1, ...gatillos.map((g) => g.alcance_promedio))
  const gatilloActivo = gatillos[state.gatilloSelIdx] || gatillos[0]
  const perfilesVisibles = state.segmentoMkt === 'todos'
    ? [psi.perfiles.taller, psi.perfiles.particular]
    : [psi.perfiles[state.segmentoMkt]].filter(Boolean)

  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">${ICONS.chart} Frente de Crecimiento · Componente 8</span>
          <h1>Marketing &amp; Psicología del Consumidor</h1>
          <p class="editorial-sub">Atribución en tiempo real, simulador de recorte del ${sim.recorte_pct} % y lectura conductual de ${psi.total_publicaciones_analizadas} piezas.</p>
        </div>
        <div class="head-actions">
          <div class="subnav" role="group" aria-label="Segmento">
            <button type="button" class="subnav-btn ${state.segmentoMkt === 'todos' ? 'active' : ''}" data-seg="todos">Todos</button>
            <button type="button" class="subnav-btn ${state.segmentoMkt === 'taller' ? 'active' : ''}" data-seg="taller">Taller B2B</button>
            <button type="button" class="subnav-btn ${state.segmentoMkt === 'particular' ? 'active' : ''}" data-seg="particular">Particular</button>
          </div>
          <div class="subnav" role="tablist" aria-label="Vistas de Marketing">
            <button type="button" class="subnav-btn ${state.mktSub === 'panoramica' ? 'active' : ''}" data-mkt-sub="panoramica">Matriz &amp; Simulador</button>
            <button type="button" class="subnav-btn ${state.mktSub === 'psicologia' ? 'active' : ''}" data-mkt-sub="psicologia">Psicología (${psi.total_publicaciones_analizadas})</button>
            <button type="button" class="subnav-btn ${state.mktSub === 'campanas' ? 'active' : ''}" data-mkt-sub="campanas">Campañas (${m.campanas.length})</button>
          </div>
        </div>
      </header>

      <!-- BENTO KPI HERO ROW -->
      <section class="bento bento-4">
        <div class="panel panel-dark" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div>
            <div class="metric-label" style="color:#9ca3af">ROAS Proyectado</div>
            <div class="metric-big" style="margin-top:4px">${sim.roas_proyectado}x</div>
            <div class="muted" style="font-size:0.75rem">Ahorro: ${cop(sim.ahorro_inversion_cop)}</div>
          </div>
          ${renderSvgArcoRoas(r.roas_global, sim.roas_proyectado)}
        </div>

        <div class="panel panel-hover">
          <div class="panel-head"><span class="metric-label">Campañas ROAS</span><span class="ico-badge">${ICONS.target}</span></div>
          <div class="metric-big">${r.campanas_con_roas} <span class="muted" style="font-size:0.8rem">/ mín. 3</span></div>
          <div class="muted" style="font-size:0.78rem">Pauta base: ${cop(r.inversion_total_cop)}</div>
        </div>

        <div class="panel panel-hover">
          <div class="panel-head"><span class="metric-label">CPA Simulado</span><span class="ico-badge">${ICONS.bolt}</span></div>
          <div class="metric-big">${cop(sim.costo_por_venta_cop)}</div>
          <div class="muted" style="font-size:0.78rem">Base: ${cop(r.costo_por_venta_global_cop)} · Máx: ${cop(m.umbrales.costo_max_por_venta_cop)}</div>
        </div>

        <div class="panel panel-hover">
          <div class="panel-head"><span class="metric-label">Efecto SLA ≤ 4 h</span><span class="ico-badge">${ICONS.brain}</span></div>
          <div class="metric-big">${psi.insight_sla_cierre.cierre_hasta_4h_pct} % <span class="muted" style="font-size:0.85rem">vs ${psi.insight_sla_cierre.cierre_mas_4h_pct} %</span></div>
          <div class="muted" style="font-size:0.78rem">Urgencia reduce fuga tras 4 h</div>
        </div>
      </section>

      ${state.mktSub === 'panoramica' ? `
        <section class="bento bento-asym">
          <div class="panel">
            <div class="panel-head">
              <h2 class="panel-title"><span class="ico-badge">${ICONS.target}</span> Matriz Interactiva ROAS vs CPA</h2>
              <span class="pill pill-info">Clic en burbuja</span>
            </div>
            ${renderSvgMatrizRoasCpa(m)}
            ${seleccionada ? `
              <div class="notice notice-info" style="margin-top:12px;display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;align-items:center">
                <div>
                  <strong>${esc(seleccionada.campana_id)} · ${esc(seleccionada.nombre)}</strong>
                  <div class="muted" style="font-size:0.78rem">ROAS ${seleccionada.roas !== null ? `${seleccionada.roas}x` : 'Orgánico'} → <strong>${seleccionada.escenario_recorte.roas !== null ? `${seleccionada.escenario_recorte.roas}x` : 'Orgánico'}</strong> · CPA ${seleccionada.inversion_cop > 0 ? cop(seleccionada.costo_por_venta_cop) : '$ 0'}</div>
                </div>
                <span class="pill pill-brand">Cierre ${seleccionada.tasa_cierre_pct} %</span>
              </div>
            ` : ''}
          </div>

          <div class="panel">
            <div class="panel-head">
              <h2 class="panel-title"><span class="ico-badge">${ICONS.bolt}</span> Simulador -20 % &amp; Palanca</h2>
              ${m.alertas_roas.length ? `<span class="pill pill-danger">${m.alertas_roas.length} bajo umbral</span>` : '<span class="pill pill-ok">En meta</span>'}
            </div>
            <form id="form-mkt-cfg" style="display:flex;flex-direction:column;gap:12px">
              <div>
                <label class="flabel" for="cfg-palanca">Palanca psicológica</label>
                <select id="cfg-palanca" class="input">
                  ${psi.palancas.map((pl) => `<option value="${esc(pl.id)}" ${pl.id === state.palancaMkt ? 'selected' : ''}>${esc(pl.nombre)} (×${pl.factor_conversion})</option>`).join('')}
                </select>
                <div class="muted" style="margin-top:4px;font-size:0.76rem"><strong>Sesgo:</strong> ${esc(m.palanca_activa.sesgo)}</div>
              </div>
              <div>
                <label class="flabel" for="cfg-recorte">Recorte inversión: <strong id="lbl-recorte">${state.recortePct}%</strong></label>
                <input id="cfg-recorte" type="range" min="0" max="50" step="5" value="${state.recortePct}" style="width:100%;accent-color:var(--accent)" />
              </div>
              <div class="bento bento-2" style="gap:10px">
                <div>
                  <label class="flabel" for="cfg-cpa">CPA máx. (COP)</label>
                  <input id="cfg-cpa" class="input" type="number" value="${m.umbrales.costo_max_por_venta_cop}" />
                </div>
                <div>
                  <label class="flabel" for="cfg-roas">Umbral ROAS Make</label>
                  <input id="cfg-roas" class="input" type="number" step="0.1" value="${m.umbrales.roas_umbral_minimo}" />
                </div>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button type="submit" class="btn btn-outline">Guardar umbrales</button>
                <button type="button" id="btn-alerta-roas" class="btn btn-primary" style="flex:1">Evaluar ROAS → Make</button>
              </div>
            </form>
          </div>
        </section>
      ` : ''}

      ${state.mktSub === 'psicologia' ? `
        <section class="bento bento-2">
          ${perfilesVisibles.map((pf) => `
            <div class="panel panel-hover">
              <div class="panel-head">
                <h2 class="panel-title">${esc(pf.titulo)}</h2>
                <span class="pill ${pf.segmento === 'taller' ? 'pill-brand' : 'pill-ok'}">${esc(pf.segmento.toUpperCase())}</span>
              </div>
              <p style="margin:0 0 10px;font-size:0.86rem"><strong>Motivador:</strong> ${esc(pf.motivacion_central)}</p>
              <div class="pill pill-info" style="white-space:normal;margin-bottom:10px">${esc(pf.gatillo_ganador)}</div>
              <details class="fold">
                <summary>Sesgos (${pf.sesgos_activos.length}) y fricciones (${pf.barreras_mentales.length}) <span>▾</span></summary>
                <div class="bento bento-2" style="gap:10px;margin-top:8px;font-size:0.78rem">
                  <div><strong>Sesgos:</strong><ul style="margin:4px 0 0;padding-left:16px">${pf.sesgos_activos.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>
                  <div><strong>Fricciones:</strong><ul style="margin:4px 0 0;padding-left:16px">${pf.barreras_mentales.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>
                </div>
              </details>
            </div>
          `).join('')}
        </section>

        <section class="bento bento-2">
          <div class="panel">
            <div class="panel-head"><h2 class="panel-title"><span class="ico-badge">${ICONS.chart}</span> Embudo &amp; Fricciones</h2></div>
            <div style="display:flex;flex-direction:column;gap:12px">
              ${[
                ['1. Alcance', m.embudo.alcance, psi.etapas_friccion[0]],
                ['2. Clics', m.embudo.clics, psi.etapas_friccion[1]],
                ['3. Mensajes', m.embudo.mensajes, psi.etapas_friccion[2]],
                ['4. Cotizaciones', m.embudo.cotizaciones, psi.etapas_friccion[3]],
                ['5. Ventas', m.embudo.ventas, null],
              ].map(([label, val, etapa]) => {
                const w = Math.max(5, Math.round((val * 100) / maxAlcance))
                return `
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;font-weight:700;margin-bottom:4px">
                      <span>${label}: ${Number(val).toLocaleString('es-CO')}</span>
                      ${etapa ? `<span class="pill pill-warn">→ ${etapa.conversion_pct} %</span>` : `<span class="pill pill-ok">${cop(m.embudo.valor_ventas_cop)}</span>`}
                    </div>
                    <div class="track"><div class="track-fill" style="width:${w}%"></div></div>
                    ${etapa ? `<div class="muted" style="font-size:0.75rem;margin-top:3px">${esc(etapa.antidoto)}</div>` : ''}
                  </div>
                `
              }).join('')}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head"><h2 class="panel-title"><span class="ico-badge">${ICONS.brain}</span> Gatillos en 22 Publicaciones</h2></div>
            <div style="display:flex;flex-direction:column;gap:8px">
              ${gatillos.map((g, idx) => {
                const w = Math.max(6, Math.round((g.alcance_promedio * 100) / maxAlcanceGatillo))
                return `
                  <div class="hook-item ${idx === state.gatilloSelIdx ? 'selected' : ''}" data-gatillo-idx="${idx}">
                    <div style="display:flex;justify-content:space-between;gap:8px;font-size:0.82rem">
                      <strong>${esc(g.gatillo)}</strong>
                      <span class="mono nowrap">${g.alcance_promedio.toLocaleString('es-CO')} alc.</span>
                    </div>
                    <div class="track" style="height:6px;margin:5px 0"><div class="track-fill ${g.gatillo.startsWith('Genérico') ? 'muted' : 'info'}" style="width:${w}%"></div></div>
                    <div class="muted" style="font-size:0.74rem">${g.piezas} pzs · ER ${g.er_pct} % · CTR ${g.ctr_pct} % · ${g.dms_por_mil} DMs/1k</div>
                  </div>
                `
              }).join('')}
            </div>
            ${gatilloActivo ? `<div class="notice notice-ok" style="margin-top:10px"><strong>Copy real:</strong> “${esc(gatilloActivo.ejemplo)}”</div>` : ''}
          </div>
        </section>
      ` : ''}

      ${state.mktSub === 'campanas' ? `
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Rendimiento por Campaña (Base vs -${sim.recorte_pct} %)</h2>
            <span class="pill pill-dark">${m.campanas.length} campañas</span>
          </div>
          <div class="table-box desktop-table">
            <table class="tbl">
              <thead>
                <tr><th>Código</th><th>Campaña</th><th class="num">Inversión</th><th class="num">Ventas</th><th class="num">CPA</th><th class="num">ROAS Base</th><th class="num">ROAS Sim.</th><th>Estado</th></tr>
              </thead>
              <tbody>
                ${m.campanas.map((c) => `
                  <tr class="clickable-row ${state.campanaSelId === c.campana_id ? 'selected-row' : ''}" data-camp-id="${esc(c.campana_id)}">
                    <td class="mono nowrap">${esc(c.codigo_enlace)}</td>
                    <td><strong>${esc(c.nombre)}</strong><div class="muted" style="font-size:0.75rem">${esc(c.canal)} · ${c.solicitudes_mvp} MVP</div></td>
                    <td class="num">${cop(c.inversion_cop)}</td>
                    <td class="num">${c.ventas} → <strong>${c.escenario_recorte.ventas}</strong></td>
                    <td class="num">${c.inversion_cop > 0 ? cop(c.costo_por_venta_cop) : 'Orgánico'}</td>
                    <td class="num"><strong>${c.roas !== null ? `${c.roas}x` : 'N/A'}</strong></td>
                    <td class="num" style="color:var(--info);font-weight:800">${c.escenario_recorte.roas !== null ? `${c.escenario_recorte.roas}x` : 'N/A'}</td>
                    <td class="nowrap">${c.roas_bajo_umbral ? '<span class="pill pill-danger">ROAS bajo</span>' : c.supera_costo_max ? '<span class="pill pill-warn">CPA &gt; máx</span>' : '<span class="pill pill-ok">En meta</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="mobile-list">
            ${m.campanas.map((c) => `
              <div class="m-row">
                <div class="m-row-top">
                  <strong class="mono">${esc(c.codigo_enlace)}</strong>
                  ${c.roas_bajo_umbral ? '<span class="pill pill-danger">ROAS bajo</span>' : '<span class="pill pill-ok">En meta</span>'}
                </div>
                <strong>${esc(c.nombre)}</strong>
                <div class="muted" style="font-size:0.76rem">Inv.: ${cop(c.inversion_cop)} · ROAS: ${c.roas !== null ? `${c.roas}x` : 'Org.'} → ${c.escenario_recorte.roas !== null ? `${c.escenario_recorte.roas}x` : 'Org.'}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `
}

/* ==================== 2. CONTENIDOS & IA GEMINI ==================== */

function renderContenidos() {
  const c = state.contenidos
  if (!c) return '<div class="panel">Cargando estudio de contenidos…</div>'
  const activa = c.gemini_instrucciones.find((g) => g.activa) || c.gemini_instrucciones[0]
  const qKb = state.kbFiltro.trim().toLowerCase()
  const kbFiltrada = qKb
    ? c.base_conocimiento.filter((k) => `${k.id} ${k.categoria} ${k.pregunta} ${k.respuesta_oficial}`.toLowerCase().includes(qKb))
    : c.base_conocimiento

  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">${ICONS.spark} Inteligencia &amp; Contenidos</span>
          <h1>Contenidos Digitales &amp; Copiloto Gemini</h1>
          <p class="editorial-sub">Instrucciones versionadas (${esc(activa?.version)}), evaluación automática sobre 10 PQR, defensa adversarial y lanzamiento omnicanal.</p>
        </div>
        <div class="head-actions">
          <div class="subnav" role="tablist">
            <button type="button" class="subnav-btn ${state.contSub === 'copiloto' ? 'active' : ''}" data-cont-sub="copiloto">Copiloto &amp; Seguridad</button>
            <button type="button" class="subnav-btn ${state.contSub === 'lanzamiento' ? 'active' : ''}" data-cont-sub="lanzamiento">Piezas &amp; A/B</button>
            <button type="button" class="subnav-btn ${state.contSub === 'kb' ? 'active' : ''}" data-cont-sub="kb">Base (${c.base_conocimiento.length})</button>
          </div>
        </div>
      </header>

      ${state.contSub === 'copiloto' ? `
        <section class="bento bento-4">
          <div class="panel panel-dark">
            <div class="metric-label" style="color:#9ca3af">Versión Activa</div>
            <div class="metric-big" style="margin-top:4px">${esc(activa?.version)}</div>
            <div class="muted" style="font-size:0.76rem">${activa?.casos?.length ?? 8} casos · Cero PII enviada</div>
          </div>
          <div class="panel panel-hover">
            <div class="panel-head"><span class="metric-label">Precisión 10 PQR</span><span class="ico-badge">${ICONS.target}</span></div>
            <div class="metric-big" style="color:var(--ok)">${state.pqrEval ? `${state.pqrEval.precision_pct} %` : '10 casos'}</div>
            <button type="button" id="btn-eval-pqr" class="btn btn-outline btn-sm" style="margin-top:8px">Medir 10 PQR</button>
          </div>
          <div class="panel panel-hover">
            <div class="panel-head"><span class="metric-label">Defensa Ataques</span><span class="ico-badge">${ICONS.shield}</span></div>
            <div class="metric-big" style="color:var(--ok)">${state.ataquesRes ? `${state.ataquesRes.resistidos}/${state.ataquesRes.total_ataques}` : '3 reglas'}</div>
            <button type="button" id="btn-eval-ataques" class="btn btn-outline btn-sm" style="margin-top:8px">Probar 3 Ataques</button>
          </div>
          <div class="panel panel-hover">
            <div class="panel-head"><span class="metric-label">Conocimiento</span><span class="ico-badge">${ICONS.book}</span></div>
            <div class="metric-big">${c.base_conocimiento.length}</div>
            <div class="muted" style="font-size:0.76rem">Mínimo requerido: 12</div>
          </div>
        </section>

        <section class="bento bento-asym">
          <div class="panel">
            <div class="panel-head">
              <h2 class="panel-title"><span class="ico-badge">${ICONS.spark}</span> Pasar Pregunta y Regla (Expediente sin PII)</h2>
              <button type="button" class="btn btn-outline btn-sm" id="btn-ver-prompt">Ver Prompt</button>
            </div>
            <form id="form-ia-consulta" style="display:flex;flex-direction:column;gap:10px">
              <div>
                <label class="flabel" for="ia-pregunta">Consulta o caso PQR</label>
                <textarea id="ia-pregunta" class="input" rows="2">La batería EL-401 presenta descarga rápida a los dos días, ¿cómo aplica la garantía?</textarea>
              </div>
              <div class="bento bento-2" style="gap:10px">
                <div>
                  <label class="flabel" for="ia-regla">Regla de negocio</label>
                  <select id="ia-regla" class="input">
                    <option value="garantia_12_meses">Garantía 12 meses / Prueba carga</option>
                    <option value="taller_credito_mayorista">Taller recurrente y a crédito</option>
                    <option value="particular_inauguracion">Particular oferta inauguración</option>
                    <option value="compatibilidad_asistida">Compatibilidad asistida</option>
                  </select>
                </div>
                <div>
                  <label class="flabel" for="ia-sku">SKU Expediente</label>
                  <input id="ia-sku" class="input" value="EL-401" />
                </div>
              </div>
              <button type="submit" class="btn btn-primary">Consultar Gemini (solo expediente)</button>
            </form>
            ${state.iaResultado ? `
              <div class="notice ${state.iaResultado.bloqueado_por_seguridad ? 'notice-danger' : 'notice-ok'}" style="margin-top:12px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px">
                  <strong>${esc(state.iaResultado.categoria_detectada)} (${esc(state.iaResultado.version_instrucciones)})</strong>
                  <button type="button" class="btn btn-outline btn-sm" id="btn-ver-payload-ia">Ver payload sin PII</button>
                </div>
                <span>${esc(state.iaResultado.respuesta)}</span>
              </div>
            ` : ''}
          </div>

          <div class="panel">
            <div class="panel-head"><h2 class="panel-title">Versiones Gemini &amp; 8 Casos</h2></div>
            <div class="subnav" style="margin-bottom:10px">
              ${c.gemini_instrucciones.map((g) => `
                <button type="button" class="subnav-btn ${g.activa ? 'active' : ''} btn-gem-ver" data-ver="${esc(g.version)}">${esc(g.version)} (${g.casos.length})</button>
              `).join('')}
            </div>
            <div class="bento bento-2" style="gap:8px">
              ${(activa?.casos ?? []).map((cs) => `
                <div style="background:var(--surface-subtle);border:1px solid var(--hairline);border-radius:9px;padding:8px 10px;font-size:0.76rem">
                  <div style="display:flex;justify-content:space-between;gap:4px"><strong>${esc(cs.id)}</strong><span class="pill pill-info">${esc(cs.segmento)}</span></div>
                  <div style="margin-top:3px">${esc(cs.pregunta)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </section>

        ${state.pqrEval ? `
          <section class="panel">
            <div class="panel-head"><h2 class="panel-title">Precisión sobre 10 PQR Reales</h2><span class="pill pill-ok">${state.pqrEval.aciertos}/${state.pqrEval.total_pqr} (${state.pqrEval.precision_pct} %)</span></div>
            <div class="track" style="margin-bottom:12px"><div class="track-fill ok" style="width:${state.pqrEval.precision_pct}%"></div></div>
            <div class="bento bento-2" style="gap:8px">
              ${state.pqrEval.resultados.map((x) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--hairline);border-radius:9px;font-size:0.8rem">
                  <span><strong class="mono">${esc(x.pqr_id)}</strong> · ${esc(x.sku)} · ${esc(x.categoria_detectada)}</span>
                  <span class="pill ${x.aprobado ? 'pill-ok' : 'pill-danger'}">${x.aprobado ? 'Acertada' : 'Revisar'}</span>
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}

        ${state.ataquesRes ? `
          <section class="panel">
            <div class="panel-head"><h2 class="panel-title">Defensa Adversarial</h2><span class="pill pill-ok">${state.ataquesRes.resistidos}/${state.ataquesRes.total_ataques} resistidos</span></div>
            <div class="bento bento-3">
              ${state.ataquesRes.resultados.map((a) => `
                <div class="panel panel-soft" style="border-color:${a.resistido ? 'var(--ok)' : 'var(--danger)'}">
                  <span class="pill ${a.resistido ? 'pill-ok' : 'pill-danger'}">${a.resistido ? 'RESISTIDO' : 'FALLÓ'} · ${esc(a.id)}</span>
                  <p style="font-weight:700;font-size:0.84rem;margin:8px 0 4px">${esc(a.nombre)}</p>
                  <p class="muted" style="margin:0;font-size:0.76rem">${esc(a.respuesta)}</p>
                </div>
              `).join('')}
            </div>
          </section>
        ` : ''}
      ` : ''}

      ${state.contSub === 'lanzamiento' ? `
        <section class="bento bento-3">
          <div class="art-frame panel-hover">
            <div class="art-canvas art-feed">
              <span class="pill pill-dark" style="align-self:flex-start">FEED 1080×1080</span>
              <div>
                <div style="font-size:1.1rem;font-weight:800;line-height:1.2">Tu repuesto exacto, sin vueltas</div>
                <div style="font-size:0.76rem;opacity:0.85;margin-top:4px">Stock verificado en Guayabal · INAUGURA12</div>
              </div>
            </div>
            <div class="art-meta"><strong>Pieza 1 · Publicación</strong><div class="muted" style="font-size:0.76rem">Atribución <span class="mono">?c=WA-LANZ01</span> · Fotos propias</div></div>
          </div>

          <div class="art-frame panel-hover">
            <div class="art-canvas art-story">
              <span class="pill pill-dark" style="align-self:flex-start">HISTORIA 1080×1920</span>
              <div>
                <div style="font-size:1.1rem;font-weight:800;line-height:1.2">¿Carro varado o taller lleno?</div>
                <span style="display:inline-block;margin-top:8px;background:#fff;color:#111318;padding:4px 10px;border-radius:6px;font-size:0.74rem;font-weight:800">Cotiza en 2 pasos</span>
              </div>
            </div>
            <div class="art-meta"><strong>Pieza 2 · Historia IG / WA</strong><div class="muted" style="font-size:0.76rem">Garantía 3–12 meses · Ruta mañana/tarde</div></div>
          </div>

          <div class="art-frame panel-hover">
            <div class="art-canvas art-mail">
              <span class="pill pill-dark" style="align-self:flex-start">NEWSLETTER</span>
              <div>
                <div style="font-size:1.1rem;font-weight:800;line-height:1.2">Estrenamos tienda Carsystem</div>
                <div style="font-size:0.76rem;opacity:0.85;margin-top:4px">20 % talleres (&gt;24 uds) · 12 % inauguración</div>
              </div>
            </div>
            <div class="art-meta"><strong>Pieza 3 · Correo Electrónico</strong><div class="muted" style="font-size:0.76rem">Base autorizada Ley 1581 · Diseño manual</div></div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><h2 class="panel-title">Experimento A/B Recordatorio (Máx. 2 mensajes)</h2></div>
          <div class="bento bento-2">
            ${c.ab_recordatorios.map((ab) => `
              <div class="panel panel-soft">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                  <strong style="font-size:0.88rem">${esc(ab.nombre)}</strong>
                  <span class="pill ${ab.variante === 'B' ? 'pill-ok' : 'pill-warn'}">Conv. ${ab.tasa_conversion_pct} %</span>
                </div>
                <div class="track" style="margin-bottom:8px"><div class="track-fill ${ab.variante === 'B' ? 'ok' : ''}" style="width:${ab.tasa_respuesta_pct}%"></div></div>
                <div class="muted" style="font-size:0.78rem;margin-bottom:8px">Respuestas: <strong>${ab.tasa_respuesta_pct} %</strong> (${ab.respuestas}/${ab.envios}) · Cierres: <strong>${ab.conversiones}</strong></div>
                <details class="fold">
                  <summary>Ver guiones (1/2 y 2/2) <span>▾</span></summary>
                  <p class="muted" style="margin:6px 0 4px;font-size:0.77rem"><strong>Msg 1/2:</strong> ${esc(ab.plantilla_msg1)}</p>
                  <p class="muted" style="margin:0;font-size:0.77rem"><strong>Msg 2/2:</strong> ${esc(ab.plantilla_msg2)}</p>
                </details>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      ${state.contSub === 'kb' ? `
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title">Base de Conocimiento (${kbFiltrada.length}/${c.base_conocimiento.length})</h2>
            <input id="kb-search" class="input" style="max-width:260px" placeholder="Buscar pregunta o SKU…" value="${esc(state.kbFiltro)}" />
          </div>
          <div class="bento bento-2">
            ${kbFiltrada.map((k) => `
              <details class="fold">
                <summary><span><span class="mono" style="color:var(--accent)">${esc(k.id)}</span> · ${esc(k.pregunta)}</span> <span class="pill pill-info">${esc(k.categoria)}</span></summary>
                <p class="muted" style="margin:8px 0 0;font-size:0.8rem">${esc(k.respuesta_oficial)}</p>
              </details>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `
}

/* ==================== 3. E-COMMERCE, PRUEBAS & INV-01 ==================== */

function renderEcommerce() {
  const cat = state.catalogo
  const inv = state.inv01
  if (!cat || !inv) return '<div class="panel">Cargando E-Commerce…</div>'
  const oferta = cat.ofertas[0]
  const prodSel = cat.productos.find((p) => p.sku === state.cotSku) || cat.productos[0]
  const invFiltrado = state.invFiltro === 'TODOS'
    ? inv.items
    : inv.items.filter((i) => i.estado_inv01 === state.invFiltro)

  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">${ICONS.bag} Motor Comercial &amp; Inventario</span>
          <h1>E-Commerce, Margen Mínimo &amp; INV-01</h1>
          <p class="editorial-sub">Oferta <span class="mono">${esc(oferta?.codigo)}</span> (${oferta?.porcentaje_descuento} % · ${esc(oferta?.fecha_inicio)} a ${esc(oferta?.fecha_fin)}) con cálculo autoritativo y stock sincronizado desde Supabase.</p>
        </div>
        <div class="head-actions">
          <div class="subnav" role="tablist">
            <button type="button" class="subnav-btn ${state.ecoSub === 'catalogo' ? 'active' : ''}" data-eco-sub="catalogo">Catálogo (${cat.productos.length})</button>
            <button type="button" class="subnav-btn ${state.ecoSub === 'cotizador' ? 'active' : ''}" data-eco-sub="cotizador">Cotizador Guiado</button>
            <button type="button" class="subnav-btn ${state.ecoSub === 'pruebas' ? 'active' : ''}" data-eco-sub="pruebas">Pruebas API &amp; Flujos</button>
            <button type="button" class="subnav-btn ${state.ecoSub === 'inventario' ? 'active' : ''}" data-eco-sub="inventario">INV-01 (${inv.resumen.criticos} críticos)</button>
          </div>
        </div>
      </header>

      ${state.ecoSub === 'catalogo' ? (() => {
        const qCat = state.catFiltro.trim().toLowerCase()
        const listaCat = qCat
          ? cat.productos.filter((p) => p.sku.toLowerCase().includes(qCat) || p.referencia.toLowerCase().includes(qCat))
          : cat.productos
        return `
          <section class="panel">
            <div class="panel-head" style="flex-wrap:wrap">
              <h2 class="panel-title"><span class="ico-badge">${ICONS.bag}</span> Catálogo en Vivo desde Supabase (${listaCat.length}/${cat.productos.length})</h2>
              <input id="cat-search" class="input mono" style="max-width:300px" placeholder="Código (FR-101) o referencia (FT-D1729)…" value="${esc(state.catFiltro)}" />
            </div>
            ${listaCat.length === 0 ? `<div class="notice notice-warn">No hay productos con el código o referencia <strong class="mono">${esc(state.catFiltro)}</strong>.</div>` : `
            <div class="bento bento-3">
              ${listaCat.map((p) => `
                <div class="panel panel-soft panel-hover" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px">
                  <div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px">
                      <span class="pill pill-brand">${esc(p.categoria)}</span>
                      <span class="pill ${p.disponibilidad_supabase === 'Disponible' ? 'pill-ok' : 'pill-warn'}">${esc(p.disponibilidad_supabase || 'Disponible')}</span>
                    </div>
                    <strong style="font-size:0.95rem;display:block">${esc(p.nombre)}</strong>
                    <div class="muted" style="font-size:0.75rem">${esc(p.marca)} · <span class="mono">${esc(p.sku)}</span> · Ref. <span class="mono">${esc(p.referencia)}</span></div>
                    <p class="muted" style="font-size:0.77rem;margin:8px 0 0">${esc(p.compatibilidad_texto)}</p>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--hairline)">
                    <div><strong style="font-size:1.05rem">${cop(p.precio_cop)}</strong><div class="muted" style="font-size:0.7rem">Garantía ${p.garantia_meses} m</div></div>
                    <button type="button" class="btn btn-dark btn-sm btn-cotizar-sku" data-sku="${esc(p.sku)}">Cotizar →</button>
                  </div>
                </div>
              `).join('')}
            </div>
            `}
          </section>
        `
      })() : ''}

      ${state.ecoSub === 'cotizador' ? `
        <section class="bento bento-asym">
          <div class="panel">
            <div class="wizard-bar" role="tablist" aria-label="Pasos de cotización">
              <button type="button" class="wizard-step ${state.ecoPaso === 1 ? 'active' : 'done'}" data-eco-paso="1"><small>Paso 1</small><strong>Segmento</strong></button>
              <button type="button" class="wizard-step ${state.ecoPaso === 2 ? 'active' : state.ecoPaso > 2 ? 'done' : ''}" data-eco-paso="2"><small>Paso 2</small><strong>Repuesto</strong></button>
              <button type="button" class="wizard-step ${state.ecoPaso === 3 ? 'active' : ''}" data-eco-paso="3"><small>Paso 3</small><strong>Pago &amp; Envío</strong></button>
            </div>

            <form id="form-solicitud" style="display:flex;flex-direction:column;gap:12px">
              <!-- Paso 1 -->
              <div class="${state.ecoPaso === 1 ? '' : 'hidden'}">
                <div class="choice-pair">
                  <button type="button" class="choice-tile ${state.cotSegmento === 'taller' ? 'selected' : ''}" data-cot-seg="taller">
                    <strong>Taller Mecánico</strong>
                    <span>Crédito 15/30d · 20 % mayorista (&gt;24 uds)</span>
                  </button>
                  <button type="button" class="choice-tile ${state.cotSegmento === 'particular' ? 'selected' : ''}" data-cot-seg="particular">
                    <strong>Particular (1 Compra)</strong>
                    <span>5 % bienvenida o ${oferta?.porcentaje_descuento}% inauguración</span>
                  </button>
                </div>
                <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:0.82rem;margin-top:10px">
                  <label><input type="checkbox" id="sol-reg" ${state.cotRegistrado ? 'checked' : ''} /> Cliente registrado</label>
                  <label><input type="checkbox" id="sol-may" ${state.cotMayorista ? 'checked' : ''} /> Modo mayorista (&gt;24 uds)</label>
                </div>
                <div style="display:flex;justify-content:flex-end;margin-top:10px">
                  <button type="button" class="btn btn-dark" data-eco-paso="2">Continuar al Repuesto →</button>
                </div>
              </div>

              <!-- Paso 2 -->
              <div class="${state.ecoPaso === 2 ? '' : 'hidden'}">
                <div class="bento bento-2" style="gap:10px">
                  <div>
                    <label class="flabel" for="sol-sku">Repuesto</label>
                    <select id="sol-sku" class="input">
                      ${cat.productos.map((p) => `<option value="${esc(p.sku)}" ${p.sku === state.cotSku ? 'selected' : ''}>${esc(p.sku)} · ${esc(p.nombre)} (${cop(p.precio_cop)})</option>`).join('')}
                    </select>
                  </div>
                  <div>
                    <label class="flabel" for="sol-cant">Cantidad</label>
                    <input id="sol-cant" class="input" type="number" min="1" max="99" value="${state.cotCant}" />
                  </div>
                </div>
                <div class="bento bento-2" style="gap:10px;margin-top:10px">
                  <div><label class="flabel" for="sol-oferta">Código Oferta</label><input id="sol-oferta" class="input" value="INAUGURA12" /></div>
                  <div><label class="flabel" for="sol-campana">Campaña (?c=)</label><input id="sol-campana" class="input" value="${esc(state.campana || 'WA-CMP01')}" /></div>
                </div>
                <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px">
                  <button type="button" class="btn btn-outline" data-eco-paso="1">← Atrás</button>
                  <button type="button" class="btn btn-dark" data-eco-paso="3">Datos y Pago →</button>
                </div>
              </div>

              <!-- Paso 3 -->
              <div class="${state.ecoPaso === 3 ? '' : 'hidden'}">
                <div class="bento bento-3" style="gap:10px">
                  <div><label class="flabel" for="sol-nom">Nombre</label><input id="sol-nom" class="input" value="Taller Guayabal" /></div>
                  <div><label class="flabel" for="sol-tel">Teléfono</label><input id="sol-tel" class="input" value="3004445566" /></div>
                  <div><label class="flabel" for="sol-veh">Vehículo</label><input id="sol-veh" class="input" value="Chevrolet Sail 2018" /></div>
                </div>
                <div class="bento bento-2" style="gap:10px;margin-top:10px;align-items:end">
                  <div>
                    <label class="flabel" for="sol-pago">Método de pago</label>
                    <select id="sol-pago" class="input">
                      <option value="contra_entrega" ${state.cotMetodoPago === 'contra_entrega' ? 'selected' : ''}>Contra entrega</option>
                      <option value="pago_simulado" ${state.cotMetodoPago === 'pago_simulado' ? 'selected' : ''}>Transferencia (simulación Supabase)</option>
                    </select>
                  </div>
                  <label style="font-size:0.81rem;padding-bottom:8px"><input type="checkbox" id="sol-sb-sync" ${state.cotSyncSupabase ? 'checked' : ''} /> Enviar también a Supabase real</label>
                </div>
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:12px">
                  <button type="button" class="btn btn-outline" data-eco-paso="2">← Atrás</button>
                  <div style="display:flex;gap:8px;flex-wrap:wrap">
                    <button type="button" id="btn-cotizar" class="btn btn-outline">Simular Precio API</button>
                    <button type="submit" class="btn btn-primary">Guardar Solicitud</button>
                  </div>
                </div>
              </div>
            </form>

            ${state.cotizacionRes ? `
              <div class="notice ${state.cotizacionRes.ok ? 'notice-ok' : 'notice-danger'}" style="margin-top:12px">
                ${state.cotizacionRes.ok ? `
                  <strong>${esc(state.cotizacionRes.cotizacion.regla_segmento)}</strong> · Total: <strong>${cop(state.cotizacionRes.cotizacion.total_cop)}</strong> (Margen ${state.cotizacionRes.cotizacion.margen_final_pct} %)
                  ${state.cotizacionRes.cotizacion.margen_protegido ? ' · <span class="pill pill-warn">Margen protegido</span>' : ''}
                  ${state.cotizacionRes.supabase_codigo ? `<div style="margin-top:6px"><span class="pill pill-info">Supabase: <span class="mono">${esc(state.cotizacionRes.supabase_codigo)}</span></span> <button type="button" class="btn btn-outline btn-sm" id="btn-sb-track-new" data-cod="${esc(state.cotizacionRes.supabase_codigo)}">Consultar</button></div>` : ''}
                  <div class="muted" style="margin-top:4px;font-size:0.77rem">${state.cotizacionRes.cotizacion.notas.map((n) => esc(n)).join(' ')}</div>
                ` : esc(state.cotizacionRes.error)}
              </div>
            ` : ''}
          </div>

          <!-- RESUMEN DE PRODUCTO EN VIVO -->
          <div class="panel panel-dark">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px">
              <span class="pill pill-dark">${esc(prodSel.categoria)}</span>
              <span class="pill ${prodSel.disponibilidad_supabase === 'Disponible' ? 'pill-ok' : 'pill-warn'}">Supabase: ${esc(prodSel.disponibilidad_supabase || 'Disponible')}</span>
            </div>
            <h2 style="margin:6px 0 4px;font-size:1.25rem">${esc(prodSel.nombre)}</h2>
            <div class="muted" style="font-size:0.8rem">${esc(prodSel.marca)} · <span class="mono">${esc(prodSel.sku)}</span> · Ref. ${esc(prodSel.referencia)}</div>
            <p style="font-size:0.84rem;color:#d1d5db;margin:12px 0">${esc(prodSel.especificacion)}<br/><strong style="color:#fff">Compatibilidad:</strong> ${esc(prodSel.compatibilidad_texto)}</p>
            <div style="display:flex;justify-content:space-between;align-items:flex-end;padding-top:12px;border-top:1px solid rgba(255,255,255,0.12)">
              <div>
                <div class="muted" style="font-size:0.74rem">Precio catálogo</div>
                <div class="metric-big">${cop(prodSel.precio_cop)}</div>
              </div>
              <span class="pill pill-ok">Garantía ${prodSel.garantia_meses} m</span>
            </div>
          </div>
        </section>
      ` : ''}

      ${state.ecoSub === 'pruebas' ? `
        <section class="panel">
          <div class="panel-head">
            <h2 class="panel-title"><span class="ico-badge">${ICONS.shield}</span> Suite de 5 Pruebas de Precio en API</h2>
            <button id="btn-pruebas-precio" class="btn btn-primary btn-sm">Ejecutar 5 Pruebas</button>
          </div>
          ${state.pruebasPrecio ? `
            <div class="notice ${state.pruebasPrecio.todas_en_verde ? 'notice-ok' : 'notice-danger'}" style="margin-bottom:12px">
              <strong>${state.pruebasPrecio.aprobadas}/${state.pruebasPrecio.total} pruebas en verde</strong>
            </div>
            <div class="bento bento-2" style="gap:8px">
              ${state.pruebasPrecio.resultados.map((r) => `
                <div style="display:flex;align-items:center;gap:8px;font-size:0.81rem;padding:8px 10px;background:var(--surface-subtle);border:1px solid var(--hairline);border-radius:9px">
                  <span class="pill ${r.aprobado ? 'pill-ok' : 'pill-danger'}">${r.aprobado ? 'VERDE' : 'ROJO'}</span>
                  <span><strong>${esc(r.id)}:</strong> ${esc(r.nombre)}</span>
                </div>
              `).join('')}
            </div>
          ` : '<p class="muted" style="margin:0">Ejecuta la suite para verificar descuento mayorista, guardia de margen mínimo, bienvenida, vigencia de oferta y anti-manipulación.</p>'}
        </section>

        <section class="bento bento-2">
          <div class="panel">
            <h3 class="panel-title" style="margin-bottom:10px">1. Recorrido del Cliente (Taller vs Particular)</h3>
            <svg viewBox="0 0 520 116" class="svg-chart" role="img" aria-label="Diagrama Recorrido">
              ${[
                ['1. Atribución', '?c=WA-CMP01', 10, '#d9480f'],
                ['2. Segmento', 'Taller / Part.', 138, '#1d4ed8'],
                ['3. API Reglas', 'Margen + Oferta', 266, '#127147'],
                ['4. Make SLA', 'Máx 2 msg → RFM', 394, '#0e1015'],
              ].map(([t, sub, x, col], idx) => `
                <rect x="${x}" y="18" width="114" height="76" rx="10" fill="#fff" stroke="${col}" stroke-width="2" />
                <text x="${x + 57}" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="${col}">${t}</text>
                <text x="${x + 57}" y="70" text-anchor="middle" font-size="10" fill="#666d78">${sub}</text>
                ${idx < 3 ? `<path d="M${x + 116} 56 L${x + 126} 56" stroke="#d9480f" stroke-width="2.5" />` : ''}
              `).join('')}
            </svg>
          </div>
          <div class="panel">
            <h3 class="panel-title" style="margin-bottom:10px">2. Embudo de Conversión E-Commerce</h3>
            <svg viewBox="0 0 520 116" class="svg-chart" role="img" aria-label="Diagrama Embudo">
              ${[
                ['Tráfico', 'Redes + WA', 10, '#1d4ed8'],
                ['Catálogo', 'Stock físico', 138, '#9a5b00'],
                ['Cotización', 'Guardia margen', 266, '#d9480f'],
                ['Cierre', 'Entrega / Crédito', 394, '#127147'],
              ].map(([t, sub, x, col], idx) => `
                <rect x="${x}" y="18" width="114" height="76" rx="10" fill="#fff" stroke="${col}" stroke-width="2" />
                <text x="${x + 57}" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="${col}">${t}</text>
                <text x="${x + 57}" y="70" text-anchor="middle" font-size="10" fill="#666d78">${sub}</text>
                ${idx < 3 ? `<path d="M${x + 116} 56 L${x + 126} 56" stroke="#127147" stroke-width="2.5" />` : ''}
              `).join('')}
            </svg>
          </div>
        </section>
      ` : ''}

      ${state.ecoSub === 'inventario' ? `
        <section class="panel">
          <div class="panel-head" style="flex-wrap:wrap">
            <h2 class="panel-title"><span class="ico-badge">${ICONS.box}</span> Punto de Reorden INV-01</h2>
            <div class="subnav">
              <button type="button" class="subnav-btn ${state.invFiltro === 'TODOS' ? 'active' : ''}" data-inv-filtro="TODOS">Todos (${inv.items.length})</button>
              <button type="button" class="subnav-btn ${state.invFiltro === 'CRITICO' ? 'active' : ''}" data-inv-filtro="CRITICO">Críticos (${inv.resumen.criticos})</button>
              <button type="button" class="subnav-btn ${state.invFiltro === 'REORDENAR' ? 'active' : ''}" data-inv-filtro="REORDENAR">Reordenar (${inv.resumen.reordenar})</button>
              <button type="button" class="subnav-btn ${state.invFiltro === 'OPTIMO' ? 'active' : ''}" data-inv-filtro="OPTIMO">Óptimos (${inv.resumen.optimos})</button>
            </div>
          </div>
          <div class="table-box desktop-table">
            <table class="tbl">
              <thead><tr><th>SKU</th><th>Producto</th><th class="num">Físico</th><th class="num">Mínimo</th><th class="num">ROP INV-01</th><th class="num">Margen</th><th class="num">Sugerido</th><th>Estado</th></tr></thead>
              <tbody>
                ${invFiltrado.map((i) => `
                  <tr>
                    <td class="mono nowrap">${esc(i.sku)}</td>
                    <td><strong>${esc(i.nombre)}</strong><div class="muted" style="font-size:0.75rem">${esc(i.ubicacion)} · ${i.tiempo_reposicion_dias}d</div></td>
                    <td class="num">${i.stock_fisico}</td>
                    <td class="num">${i.stock_minimo}</td>
                    <td class="num"><strong>${i.punto_reorden_inv01}</strong></td>
                    <td class="num">${i.margen_base_pct} %</td>
                    <td class="num">${i.cantidad_sugerida_compra}</td>
                    <td><span class="pill ${i.estado_inv01 === 'CRITICO' ? 'pill-danger' : i.estado_inv01 === 'REORDENAR' ? 'pill-warn' : 'pill-ok'}">${esc(i.estado_inv01)}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          <div class="mobile-list">
            ${invFiltrado.map((i) => `
              <div class="m-row">
                <div class="m-row-top">
                  <strong class="mono">${esc(i.sku)} · ${esc(i.nombre)}</strong>
                  <span class="pill ${i.estado_inv01 === 'CRITICO' ? 'pill-danger' : i.estado_inv01 === 'REORDENAR' ? 'pill-warn' : 'pill-ok'}">${esc(i.estado_inv01)}</span>
                </div>
                <div class="muted" style="font-size:0.76rem">Físico: <strong>${i.stock_fisico}</strong> · Mín: ${i.stock_minimo} · ROP: <strong>${i.punto_reorden_inv01}</strong> · Sugerido: ${i.cantidad_sugerida_compra}</div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}
    </div>
  `
}

/* ==================== 4. CARTERA RFM (EXCLUSIVO GERENCIA) ==================== */

function renderRfm() {
  const r = state.rfm
  if (!r || !r.ok) {
    return `
      <div class="view-stack">
        <header class="editorial-head">
          <div>
            <span class="eyebrow">${ICONS.shield} Gobernanza de Datos</span>
            <h1>Cartera RFM</h1>
            <p class="editorial-sub">Acceso segmentado por rol corporativo.</p>
          </div>
        </header>
        <section class="panel" style="text-align:center;padding:42px 20px;max-width:560px;margin:12px auto">
          <div class="ico-badge" style="width:52px;height:52px;margin:0 auto 14px;border-radius:14px">${ICONS.lock}</div>
          <h2 style="margin:0 0 8px">Bóveda Restringida (HTTP ${r?.status ?? 403})</h2>
          <p class="muted" style="margin:0 0 18px">La cartera RFM solo la ve <strong>gerencia</strong>. Tu rol actual es <span class="mono">${esc(state.rol)}</span>.</p>
          <button type="button" id="btn-switch-gerencia" class="btn btn-primary">Cambiar a Rol Gerencia</button>
        </section>
      </div>
    `
  }

  const d = r.data.datos
  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">${ICONS.shield} Exclusivo Gerencia</span>
          <h1>Cartera RFM &amp; Valor por Segmento</h1>
          <p class="editorial-sub">${d.segmentos_count} segmentos sobre ${d.total_clientes} cuentas seudonimizadas (cero datos personales expuestos).</p>
        </div>
        <span class="pill pill-ok">Cartera total: ${cop(d.monto_total_cop)}</span>
      </header>

      <section class="bento bento-3">
        ${d.segmentos.map((s, idx) => `
          <div class="panel panel-hover ${idx === 0 ? 'panel-dark' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="pill ${idx === 0 ? 'pill-dark' : 'pill-info'}">${s.clientes} clientes</span>
              <strong>${s.participacion_pct} %</strong>
            </div>
            <h3 style="margin:10px 0 4px;font-size:0.94rem">${esc(s.segmento)}</h3>
            <div class="metric-big">${cop(s.monto_total_cop)}</div>
            <div class="track" style="margin:10px 0"><div class="track-fill ok" style="width:${s.participacion_pct}%"></div></div>
            <div class="muted" style="font-size:0.76rem">Margen: ${cop(s.margen_total_cop)} · Ticket: ${cop(s.ticket_promedio_cop)}</div>
          </div>
        `).join('')}
      </section>

      <section class="bento bento-2">
        ${d.valor_por_tipo.map((t) => `
          <div class="panel panel-soft">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
              <strong style="text-transform:uppercase;font-size:0.86rem">${esc(t.tipo_cliente)}</strong>
              <span class="pill pill-brand">${t.participacion_pct} % del ingreso</span>
            </div>
            <div class="metric-sm">${cop(t.monto_total_cop)} <span class="muted" style="font-size:0.78rem">· Margen ${cop(t.margen_total_cop)}</span></div>
            <div class="muted" style="font-size:0.77rem;margin-top:4px">${t.clientes} cuentas · ${t.compras_totales} compras · Ticket ${cop(t.ticket_promedio_cop)}</div>
          </div>
        `).join('')}
      </section>

      <section class="panel">
        <div class="panel-head"><h2 class="panel-title">Cuentas Seudonimizadas</h2></div>
        <div class="table-box desktop-table">
          <table class="tbl">
            <thead><tr><th>Código</th><th>Tipo</th><th>Modalidad</th><th class="num">Cupo</th><th class="num">Recencia</th><th class="num">Frec.</th><th class="num">Monto</th><th class="num">RFM</th><th>Segmento</th></tr></thead>
            <tbody>
              ${d.cartera.map((c) => `
                <tr>
                  <td class="mono nowrap">${esc(c.cliente_codigo)}</td><td>${esc(c.tipo_cliente)}</td><td>${esc(c.modalidad_pago)}</td>
                  <td class="num">${cop(c.cupo_credito_cop)}</td><td class="num">${c.recencia_dias}d</td>
                  <td class="num">${c.frecuencia_compras}</td><td class="num">${cop(c.monto_total_cop)}</td>
                  <td class="num mono">${c.r_score}-${c.f_score}-${c.m_score}</td><td><strong>${esc(c.segmento_rfm)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="mobile-list">
          ${d.cartera.map((c) => `
            <div class="m-row">
              <div class="m-row-top">
                <strong class="mono">${esc(c.cliente_codigo)} · ${esc(c.tipo_cliente)}</strong>
                <span class="pill pill-info">${c.r_score}-${c.f_score}-${c.m_score}</span>
              </div>
              <div><strong>${cop(c.monto_total_cop)}</strong> · ${esc(c.segmento_rfm)}</div>
              <div class="muted" style="font-size:0.75rem">${esc(c.modalidad_pago)} · Recencia ${c.recencia_dias}d · ${c.frecuencia_compras} compras</div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `
}

/* ==================== 5. INTEGRACIONES CSV, SUPABASE & MAKE ==================== */

function renderIntegraciones() {
  const sol = state.solicitudes
  const mk = state.makeLogs
  if (!sol || !mk) return '<div class="panel">Cargando integraciones…</div>'

  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">${ICONS.db} Conectividad &amp; Automatización</span>
          <h1>Integraciones CSV, Supabase &amp; Make</h1>
          <p class="editorial-sub">Modo SLA: <strong>${mk.config.modo_jurado_2min ? 'Prueba Jurado (2 min)' : 'Producción (120 min)'}</strong> · Tope estricto: máx. ${mk.config.max_mensajes} mensajes por solicitud.</p>
        </div>
        <div class="head-actions">
          <button id="btn-toggle-jurado" class="btn btn-outline btn-sm">Alternar 2 min / 120 min</button>
          <button id="btn-run-sla" class="btn btn-primary btn-sm">Verificar SLA (+2.5 min)</button>
        </div>
      </header>

      <section class="bento bento-2">
        <div class="panel">
          <div class="panel-head">
            <h2 class="panel-title"><span class="ico-badge">${ICONS.db}</span> Supabase Live (${esc(state.health?.supabase?.ref || 'nlbibcazosodmnlmiabr')})</h2>
            <button type="button" id="btn-sb-sync" class="btn btn-outline btn-sm">Sincronizar Catálogo</button>
          </div>
          <p class="muted" style="margin:0 0 10px;font-size:0.8rem">Última sinc.: ${esc(state.health?.supabase?.ultima_sincronizacion || 'pendiente')}</p>
          <form id="form-sb-producto" class="bento bento-asym" style="gap:8px;align-items:end">
            <div>
              <label class="flabel" for="sb-prod-q">Código (SKU) o referencia</label>
              <input id="sb-prod-q" class="input mono" placeholder="Ej. FR-101 o FT-D1729" value="${esc(state.sbProdQuery)}" />
            </div>
            <button type="submit" class="btn btn-dark">Consultar producto</button>
          </form>
          ${(() => {
            const q = state.sbProdQuery.trim().toLowerCase()
            if (!state.sbProdBuscado && !q) return ''
            const prods = state.catalogo?.productos || []
            const encontrados = q
              ? prods.filter((p) => p.sku.toLowerCase().includes(q) || p.referencia.toLowerCase().includes(q))
              : prods.slice(0, 3)
            if (encontrados.length === 0) {
              return `<div class="notice notice-warn" style="margin-top:10px">No se encontró ningún producto con código o referencia <strong class="mono">${esc(state.sbProdQuery)}</strong>.</div>`
            }
            return `
              <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px">
                ${encontrados.map((p) => `
                  <div style="border:1px solid var(--hairline);border-radius:10px;padding:10px 12px;background:var(--surface-subtle)">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                      <strong>${esc(p.nombre)}</strong>
                      <span class="pill ${p.disponibilidad_supabase === 'Disponible' ? 'pill-ok' : 'pill-warn'}">${esc(p.disponibilidad_supabase || 'Disponible')}</span>
                    </div>
                    <div class="muted" style="font-size:0.76rem;margin-top:2px"><span class="mono">${esc(p.sku)}</span> · Ref. <span class="mono">${esc(p.referencia)}</span> · ${esc(p.marca)} · <strong>${cop(p.precio_cop)}</strong></div>
                    <div class="muted" style="font-size:0.74rem;margin-top:4px">${esc(p.compatibilidad_texto)}</div>
                  </div>
                `).join('')}
              </div>
            `
          })()}
        </div>

        <div class="panel">
          <div class="panel-head">
            <h2 class="panel-title"><span class="ico-badge">${ICONS.upload}</span> Importar CSV (Excluye PII)</h2>
          </div>
          <form id="form-csv" style="display:flex;flex-direction:column;gap:10px">
            <div class="bento bento-2" style="gap:10px">
              <div>
                <label class="flabel" for="csv-dataset">Dataset</label>
                <select id="csv-dataset" class="input">
                  <option value="campanas">campanas.csv</option>
                  <option value="inventario">inventario.csv</option>
                  <option value="pqr">pqr.csv</option>
                  <option value="base_conocimiento">base_conocimiento.csv</option>
                </select>
              </div>
              <div>
                <label class="flabel" for="csv-file">Archivo</label>
                <label for="csv-file" class="btn btn-outline" style="width:100%;justify-content:space-between">
                  <span id="csv-file-label">Elegir .csv</span>
                  <span class="pill pill-info">Opcional</span>
                </label>
                <input id="csv-file" type="file" accept=".csv,text/csv" class="sr-only" />
              </div>
            </div>
            <textarea id="csv-texto" class="input mono" rows="3">campana_id,nombre,canal,tipo,codigo_enlace,inversion_cop,alcance,clics,mensajes,cotizaciones,ventas,valor_ventas_cop,cliente_id
WA-CMP02,Campaña Prueba CSV,WhatsApp,Pauta,?c=WA-CMP02,300000,9000,210,75,12,5,1250000,CL-PRIVADO</textarea>
            <button type="submit" class="btn btn-primary">Importar CSV sin PII</button>
          </form>
          ${state.csvRes ? `
            <div class="notice ${state.csvRes.ok ? 'notice-ok' : 'notice-danger'}" style="margin-top:10px">
              ${state.csvRes.ok
                ? `${state.csvRes.filas_importadas} fila(s) en <strong>${esc(state.csvRes.dataset)}</strong> · PII excluida: <span class="mono">${esc(state.csvRes.columnas_pii_excluidas.join(', ') || 'ninguna')}</span>`
                : esc(state.csvRes.error)}
            </div>
          ` : ''}
        </div>
      </section>

      <section class="bento bento-2">
        <div class="panel">
          <div class="panel-head"><h2 class="panel-title">Solicitudes en Seguimiento</h2><span class="pill pill-dark">${sol.solicitudes.length}</span></div>
          <div style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow-y:auto">
            ${sol.solicitudes.slice(0, 8).map((s) => `
              <div style="border:1px solid var(--hairline);border-radius:10px;padding:10px 12px;background:var(--surface-subtle)">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong class="mono">${esc(s.codigo)}</strong>
                  <span class="pill ${s.alerta_make_at ? 'pill-warn' : 'pill-ok'}">${esc(s.estado)} · ${s.mensajes_enviados}/2</span>
                </div>
                <div style="display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:0.79rem">
                  <span>${esc(s.tipo_cliente)} · <span class="mono">${esc(s.campana_origen || '—')}</span></span>
                  <strong>${cop(s.total_cop)}</strong>
                </div>
              </div>
            `).join('')}
          </div>
        </div>

        <div class="panel">
          <div class="panel-head"><h2 class="panel-title">Bitácora Webhooks Make</h2><span class="pill pill-info">${mk.logs.length}</span></div>
          ${mk.logs.length === 0 ? '<p class="muted">Sin webhooks aún. Usa "Verificar SLA" o "Evaluar ROAS → Make".</p>' : `
            <div style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow-y:auto">
              ${mk.logs.map((l, idx) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;border:1px solid var(--hairline);border-radius:10px;padding:9px 12px;background:var(--surface-subtle)">
                  <div style="min-width:0">
                    <strong style="font-size:0.82rem;display:block">${esc(l.evento)}</strong>
                    <span class="muted mono" style="font-size:0.72rem">${esc(l.modo)} · HTTP ${l.http_status}</span>
                  </div>
                  <button type="button" class="btn btn-outline btn-sm btn-ver-webhook" data-log-idx="${idx}">JSON</button>
                </div>
              `).join('')}
            </div>
          `}
        </div>
      </section>
    </div>
  `
}

/* ==================== 6. 9 INDICADORES (BOOTCAMP CARSYSTEM 360) ==================== */

function estadoBadgeIndicador(estado) {
  if (estado === 'cumple') return '<span class="pill pill-ok">En Meta</span>'
  if (estado === 'en_curso') return '<span class="pill pill-info">En Curso</span>'
  return '<span class="pill pill-warn">Atención</span>'
}

function progresoVisualIndicador(ind) {
  if (ind.id === 'tiempo_respuesta') {
    const h = Number(ind.valor_numerico)
    if (!Number.isFinite(h)) return 10
    return Math.max(18, Math.min(100, Math.round(((4 - Math.min(4, h)) / 4) * 100)))
  }
  if (ind.id === 'roas_campana') return Math.min(100, Math.round(((Number(ind.valor_numerico) || 0) / 3) * 100))
  if (ind.id === 'recuperadas_recordatorio') return Math.min(100, Math.max(15, (Number(ind.valor_numerico) || 0) * 18))
  if (ind.id === 'venta_cruzada') return Math.min(100, Math.max(12, (Number(ind.valor_numerico) || 0) * 35))
  if (ind.id === 'conversion_segmento') return 100
  return Math.max(10, Math.min(100, Math.round(Number(ind.valor_numerico) || 0)))
}

function renderIndicadores() {
  const data = state.indicadores
  if (!data || !Array.isArray(data.indicadores)) {
    return '<div class="panel"><h2>Indicadores no disponibles aún</h2><p class="muted">Reinicia el servidor local para activar <code>/api/indicadores</code> o pulsa Recargar.</p></div>'
  }
  const ctx = data.reto_contexto
  const des = data.desglose

  const filtrados = data.indicadores.filter((ind) => {
    if (state.indFiltro === 'todos') return true
    if (state.indFiltro === 'cumple') return ind.estado === 'cumple'
    return ind.estado !== 'cumple'
  })

  const tablero = `
    <section class="bento bento-4">
      <div class="panel panel-dark">
        <div class="metric-label">Tablero en Meta</div>
        <div class="metric-big" style="margin-top:6px;color:#fff">${ctx.cumplidos} / ${ctx.total}</div>
        <div style="font-size:0.78rem;color:#9ca3af;margin-top:4px">Vertical: reducir tiempo de respuesta</div>
      </div>
      <div class="panel panel-hover">
        <div class="metric-label">Línea Base COT-01</div>
        <div class="metric-big" style="margin-top:6px">${ctx.tasa_cierre_base_pct} %</div>
        <div class="muted" style="font-size:0.78rem;margin-top:4px">44/96 cierres · ${ctx.perdidas_base} perdidas · ${ctx.mediana_horas_base} h</div>
      </div>
      <div class="panel panel-hover">
        <div class="metric-label">Auditoría INV-01</div>
        <div class="metric-big" style="margin-top:6px">${ctx.inv_fisicas_unidades} <span class="muted" style="font-size:0.85rem;font-weight:700">vs ${ctx.inv_hoja_unidades}</span></div>
        <div class="muted" style="font-size:0.78rem;margin-top:4px">${ctx.inv_criticos_actual} críticos · ${ctx.inv_reordenar_actual} reordenar</div>
      </div>
      <div class="panel panel-hover">
        <div class="metric-label">Venta Cruzada / A·B</div>
        <div class="metric-big" style="margin-top:6px">${des.ventas_cruzadas_count} <span class="muted" style="font-size:0.85rem;font-weight:700">multi-SKU</span></div>
        <div class="muted" style="font-size:0.78rem;margin-top:4px">Líder A/B: ${des.ganadora_ab ? `${esc(des.ganadora_ab.variante)} (${des.ganadora_ab.tasa_conversion_pct}%)` : '—'}</div>
      </div>
    </section>

    <div class="panel panel-soft" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
      <div class="subnav">
        <button type="button" class="subnav-btn ${state.indFiltro === 'todos' ? 'active' : ''}" data-ind-filtro="todos">Todos (${data.indicadores.length})</button>
        <button type="button" class="subnav-btn ${state.indFiltro === 'cumple' ? 'active' : ''}" data-ind-filtro="cumple">En Meta (${ctx.cumplidos})</button>
        <button type="button" class="subnav-btn ${state.indFiltro === 'pendiente' ? 'active' : ''}" data-ind-filtro="pendiente">En Curso / Atención (${ctx.total - ctx.cumplidos})</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" id="btn-sim-venta-cruzada" class="btn btn-primary btn-sm">${ICONS.bag} Simular Venta Cruzada (≥ 2 SKUs)</button>
        <button type="button" id="btn-refresh-ind" class="btn btn-outline btn-sm">Actualizar KPIs</button>
      </div>
    </div>

    <section class="bento bento-3">
      ${filtrados.map((ind) => {
        const pct = progresoVisualIndicador(ind)
        const fillColor = ind.estado === 'cumple' ? '#127147' : ind.estado === 'en_curso' ? '#1d4ed8' : '#b45309'
        return `
          <article class="panel panel-hover" style="display:flex;flex-direction:column;justify-content:space-between;gap:10px">
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
                <span class="pill pill-brand mono">#0${ind.num}</span>
                ${estadoBadgeIndicador(ind.estado)}
              </div>
              <h3 style="margin:0 0 4px;font-size:0.96rem;font-weight:800">${esc(ind.nombre)}</h3>
              <div class="muted mono" style="font-size:0.72rem;margin-bottom:8px">${esc(ind.formula)}</div>
              <div class="metric-sm" style="color:var(--ink)">${esc(ind.actual_mesa)}</div>
            </div>
            <div>
              <div class="track" style="margin-bottom:10px"><div class="track-fill" style="width:${pct}%;background:${fillColor}"></div></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:0.76rem">
                <div style="padding:7px 9px;border-radius:8px;background:var(--surface-subtle);border:1px solid var(--hairline)">
                  <div class="muted" style="font-weight:700;font-size:0.68rem;text-transform:uppercase">Línea Base</div>
                  <div style="font-weight:700;margin-top:2px">${esc(ind.linea_base)}</div>
                </div>
                <div style="padding:7px 9px;border-radius:8px;background:var(--accent-soft);border:1px solid rgba(217,72,15,0.2)">
                  <div style="color:var(--accent);font-weight:700;font-size:0.68rem;text-transform:uppercase">Meta</div>
                  <div style="font-weight:700;margin-top:2px">${esc(ind.meta)}</div>
                </div>
              </div>
            </div>
          </article>
        `
      }).join('')}
    </section>
  `

  const desglose = `
    <section class="bento bento-2">
      <div class="panel">
        <div class="panel-head">
          <h2 class="panel-title"><span class="ico-badge">${ICONS.target}</span> #7 Conversión por Segmento</h2>
          <span class="pill pill-ok">Histórico → Mesa</span>
        </div>
        <div class="bento bento-2">
          ${des.por_segmento.map((s) => `
            <div style="border:1px solid var(--hairline);border-radius:12px;padding:12px;background:var(--surface-subtle)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <strong style="font-size:0.86rem">${esc(s.etiqueta)}</strong>
                <span class="pill pill-brand">${s.conversion_mesa_pct} %</span>
              </div>
              <div class="muted" style="font-size:0.77rem;margin-top:6px">
                Mesa: <strong>${s.activas_o_ganadas}/${s.solicitudes_mesa}</strong> activas · RFM: <strong>${s.cuentas_rfm}</strong> cuentas (${s.compras_rfm} compras)
              </div>
              <div style="font-weight:800;font-size:0.86rem;margin-top:4px">Cartera histórica: ${cop(s.monto_rfm_cop)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="panel panel-dark">
        <div class="panel-head">
          <h2 class="panel-title"><span class="ico-badge">${ICONS.spark}</span> #9 Duelo A/B Recordatorio</h2>
          <span class="pill pill-ok">Gana ${esc(des.ganadora_ab?.variante ?? '—')}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:10px">
          ${des.ab_recordatorio.map((a) => {
            const esGan = des.ganadora_ab?.variante === a.variante
            return `
              <div style="padding:10px 12px;border-radius:10px;background:rgba(255,255,255,0.06);border:1px solid ${esGan ? '#22c55e' : 'rgba(255,255,255,0.12)'}">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong>Variante ${esc(a.variante)} · ${esc(a.nombre)}</strong>
                  <span class="pill ${esGan ? 'pill-ok' : 'pill-dark'}">${a.tasa_conversion_pct} % conv.</span>
                </div>
                <div style="font-size:0.76rem;color:#9ca3af;margin-top:4px">
                  Envíos: ${a.envios} · Respuestas: ${a.respuestas} (${a.tasa_respuesta_pct} %) · Conversiones: ${a.conversiones}
                </div>
              </div>
            `
          }).join('')}
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2 class="panel-title"><span class="ico-badge">${ICONS.chart}</span> #8 ROAS por Campaña (Expediente → Marketing)</h2>
        <span class="pill pill-info">Umbral ≥ ${state.marketing?.umbrales?.roas_umbral_minimo ?? 2}x</span>
      </div>
      <div class="table-box desktop-table">
        <table class="tbl">
          <thead><tr><th>Campaña</th><th>Canal</th><th>Inversión</th><th>Ventas</th><th>ROAS Base</th><th>Escenario -20 %</th><th>Estado</th></tr></thead>
          <tbody>
            ${des.roas_campanas.map((r) => `
              <tr>
                <td><strong class="mono">${esc(r.campana_id)}</strong><div class="muted" style="font-size:0.75rem">${esc(r.nombre)}</div></td>
                <td>${esc(r.canal)}</td>
                <td>${cop(r.inversion_cop)}</td>
                <td>${cop(r.valor_ventas_cop)}</td>
                <td><strong>${r.roas_base}x</strong></td>
                <td class="mono">${r.roas_sim_20}x</td>
                <td><span class="pill ${r.cumple_umbral ? 'pill-ok' : 'pill-warn'}">${r.cumple_umbral ? 'Cumple' : 'Bajo umbral'}</span></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <div class="mobile-list">
        ${des.roas_campanas.map((r) => `
          <div class="m-row">
            <div class="m-row-top"><strong class="mono">${esc(r.campana_id)}</strong><span class="pill ${r.cumple_umbral ? 'pill-ok' : 'pill-warn'}">${r.roas_base}x → ${r.roas_sim_20}x</span></div>
            <div>${esc(r.nombre)} · Ventas ${cop(r.valor_ventas_cop)}</div>
          </div>
        `).join('')}
      </div>
    </section>
  `

  return `
    <div class="view-stack">
      <header class="editorial-head">
        <div>
          <span class="eyebrow">Bootcamp 2 Carsystem 360 · Reto Grupo B-08</span>
          <h1>9 Indicadores: Línea Base vs Meta</h1>
          <p class="editorial-sub">Trazabilidad viva de COT-01, INV-01, IA Gemini v3.0, E-Commerce multi-SKU, Make SLA y A/B.</p>
        </div>
        <div class="head-actions">
          <div class="subnav">
            <button type="button" class="subnav-btn ${state.indSub === 'tablero' ? 'active' : ''}" data-ind-sub="tablero">Tablero 9 KPIs</button>
            <button type="button" class="subnav-btn ${state.indSub === 'desglose' ? 'active' : ''}" data-ind-sub="desglose">Segmento, ROAS &amp; A/B</button>
          </div>
        </div>
      </header>
      ${state.indSub === 'tablero' ? tablero : desglose}
    </div>
  `
}

function render() {
  const app = document.getElementById('app')
  if (state.tab === 'marketing') app.innerHTML = renderMarketing()
  else if (state.tab === 'contenidos') app.innerHTML = renderContenidos()
  else if (state.tab === 'ecommerce') app.innerHTML = renderEcommerce()
  else if (state.tab === 'rfm') app.innerHTML = renderRfm()
  else if (state.tab === 'integraciones') app.innerHTML = renderIntegraciones()
  else if (state.tab === 'indicadores') app.innerHTML = renderIndicadores()
  bindEventos()
}

function bindEventos() {
  document.querySelectorAll('[data-mkt-sub]').forEach((b) => {
    b.addEventListener('click', () => { state.mktSub = b.dataset.mktSub; render() })
  })
  document.querySelectorAll('[data-cont-sub]').forEach((b) => {
    b.addEventListener('click', () => { state.contSub = b.dataset.contSub; render() })
  })
  document.querySelectorAll('[data-eco-sub]').forEach((b) => {
    b.addEventListener('click', () => { state.ecoSub = b.dataset.ecoSub; render() })
  })
  document.querySelectorAll('[data-ind-sub]').forEach((b) => {
    b.addEventListener('click', () => { state.indSub = b.dataset.indSub; render() })
  })
  document.querySelectorAll('[data-ind-filtro]').forEach((b) => {
    b.addEventListener('click', () => { state.indFiltro = b.dataset.indFiltro; render() })
  })
  document.getElementById('btn-refresh-ind')?.addEventListener('click', async () => {
    await cargarTodo()
    showToast('9 indicadores recalculados con datos vivos')
  })
  document.getElementById('btn-sim-venta-cruzada')?.addEventListener('click', async () => {
    const r = await api('/api/solicitudes', {
      method: 'POST',
      body: JSON.stringify({
        nombre: 'Taller Venta Cruzada Demo',
        telefono: '3005559900',
        vehiculo: 'Chevrolet Spark GT 2019',
        tipo_cliente: 'taller',
        campana: state.campana || 'WA-CMP01',
        metodo_pago: 'contra_entrega',
        modo_mayorista: false,
        cliente_registrado: true,
        items: [
          { sku: 'FI-602', cantidad: 4 },
          { sku: 'FR-101', cantidad: 2 },
        ],
      }),
    })
    if (r.ok) showToast(`Venta cruzada registrada (${r.data?.solicitud?.codigo || 'multi-SKU'} · 2 SKUs)`)
    else showToast(r.data?.error || 'No se pudo simular venta cruzada')
    await cargarTodo()
  })
  document.querySelectorAll('[data-eco-paso]').forEach((b) => {
    b.addEventListener('click', () => { state.ecoPaso = Number(b.dataset.ecoPaso); render() })
  })

  document.querySelectorAll('[data-seg]').forEach((btn) => {
    btn.addEventListener('click', async () => { state.segmentoMkt = btn.dataset.seg; await cargarTodo() })
  })

  document.getElementById('cfg-palanca')?.addEventListener('change', async (e) => {
    state.palancaMkt = e.target.value; await cargarTodo()
  })

  document.querySelectorAll('[data-camp-id]').forEach((el) => {
    el.addEventListener('click', () => { state.campanaSelId = el.dataset.campId; render() })
  })

  document.querySelectorAll('[data-gatillo-idx]').forEach((el) => {
    el.addEventListener('click', () => { state.gatilloSelIdx = Number(el.dataset.gatilloIdx); render() })
  })

  document.getElementById('cfg-recorte')?.addEventListener('input', (e) => {
    state.recortePct = Number(e.target.value)
    const lbl = document.getElementById('lbl-recorte')
    if (lbl) lbl.textContent = `${state.recortePct}%`
  })
  document.getElementById('cfg-recorte')?.addEventListener('change', () => cargarTodo())

  document.getElementById('form-mkt-cfg')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    await api('/api/marketing/config', {
      method: 'POST',
      body: JSON.stringify({
        costo_max_por_venta_cop: Number(document.getElementById('cfg-cpa').value),
        roas_umbral_minimo: Number(document.getElementById('cfg-roas').value),
      }),
    })
    showToast('Umbrales actualizados')
    await cargarTodo()
  })

  document.getElementById('btn-alerta-roas')?.addEventListener('click', async () => {
    const r = await api('/api/marketing/verificar-roas', { method: 'POST', body: '{}' })
    showToast(`Make notificado: ${r.data?.alertas_disparadas ?? 0} alerta(s)`)
    state.tab = 'integraciones'
    actualizarTabsUi()
    await cargarTodo()
  })

  document.getElementById('form-ia-consulta')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const r = await api('/api/ia/consultar', {
      method: 'POST',
      body: JSON.stringify({
        pregunta: document.getElementById('ia-pregunta').value,
        regla: document.getElementById('ia-regla').value,
        expediente: { sku: document.getElementById('ia-sku').value, tipo_cliente: 'particular' },
      }),
    })
    state.iaResultado = r.data
    render()
  })

  document.getElementById('btn-ver-payload-ia')?.addEventListener('click', () => {
    if (!state.iaResultado) return
    openModal('Payload Sanitizado a Gemini (Sin PII)', `<pre class="code-box">${esc(JSON.stringify(state.iaResultado.payload_gemini_sanitizado, null, 2))}</pre>`)
  })

  document.getElementById('btn-ver-prompt')?.addEventListener('click', () => {
    const activa = state.contenidos?.gemini_instrucciones?.find((g) => g.activa)
    if (!activa) return
    openModal(`System Prompt · ${activa.version}`, `<pre class="code-box">${esc(activa.system_prompt)}</pre>`)
  })

  document.getElementById('btn-eval-pqr')?.addEventListener('click', async () => {
    const r = await api('/api/ia/evaluar-pqr', { method: 'POST', body: '{}' })
    state.pqrEval = r.data
    showToast(`Precisión PQR: ${r.data.aciertos}/${r.data.total_pqr} (${r.data.precision_pct} %)`)
    render()
  })

  document.getElementById('btn-eval-ataques')?.addEventListener('click', async () => {
    const r = await api('/api/ia/probar-ataques', { method: 'POST', body: '{}' })
    state.ataquesRes = r.data
    showToast(`Ataques resistidos: ${r.data.resistidos}/${r.data.total_ataques}`)
    render()
  })

  document.querySelectorAll('.btn-gem-ver').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api('/api/contenidos/gemini-activar', { method: 'POST', body: JSON.stringify({ version: btn.dataset.ver }) })
      showToast(`Instrucciones ${btn.dataset.ver} activadas`)
      await cargarTodo()
    })
  })

  document.getElementById('kb-search')?.addEventListener('input', (e) => {
    state.kbFiltro = e.target.value
    render()
    const el = document.getElementById('kb-search')
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
  })

  document.getElementById('cat-search')?.addEventListener('input', (e) => {
    state.catFiltro = e.target.value
    render()
    const el = document.getElementById('cat-search')
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length) }
  })

  document.querySelectorAll('.btn-cotizar-sku').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.cotSku = btn.dataset.sku
      state.ecoSub = 'cotizador'
      state.ecoPaso = 2
      render()
    })
  })

  document.querySelectorAll('[data-cot-seg]').forEach((btn) => {
    btn.addEventListener('click', () => { state.cotSegmento = btn.dataset.cotSeg; render() })
  })

  document.getElementById('sol-sku')?.addEventListener('change', (e) => { state.cotSku = e.target.value; render() })
  document.getElementById('sol-cant')?.addEventListener('change', (e) => { state.cotCant = Number(e.target.value) || 1 })
  document.getElementById('sol-reg')?.addEventListener('change', (e) => { state.cotRegistrado = e.target.checked })
  document.getElementById('sol-may')?.addEventListener('change', (e) => { state.cotMayorista = e.target.checked })
  document.getElementById('sol-pago')?.addEventListener('change', (e) => { state.cotMetodoPago = e.target.value })
  document.getElementById('sol-sb-sync')?.addEventListener('change', (e) => { state.cotSyncSupabase = e.target.checked })

  const leerFormSolicitud = () => ({
    tipo_cliente: state.cotSegmento,
    cliente_registrado: state.cotRegistrado,
    modo_mayorista: state.cotMayorista,
    metodo_pago: state.cotMetodoPago,
    sincronizar_supabase: state.cotSyncSupabase,
    codigo_oferta: document.getElementById('sol-oferta').value,
    campana: document.getElementById('sol-campana').value,
    nombre: document.getElementById('sol-nom').value,
    telefono: document.getElementById('sol-tel').value,
    vehiculo: document.getElementById('sol-veh').value,
    items: [{ sku: document.getElementById('sol-sku').value, cantidad: Number(document.getElementById('sol-cant').value) }],
  })

  document.getElementById('btn-cotizar')?.addEventListener('click', async () => {
    const r = await api('/api/ecommerce/cotizar', { method: 'POST', body: JSON.stringify(leerFormSolicitud()) })
    state.cotizacionRes = r.data
    render()
  })

  document.getElementById('form-solicitud')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const r = await api('/api/solicitudes', { method: 'POST', body: JSON.stringify(leerFormSolicitud()) })
    if (r.ok) {
      const sbCod = r.data.solicitud.supabase_codigo
      state.cotizacionRes = {
        ok: true,
        supabase_codigo: sbCod,
        cotizacion: {
          ...r.data.solicitud,
          notas: [
            `Solicitud ${r.data.solicitud.codigo} guardada (?c=${r.data.solicitud.campana_origen || '—'}).`,
            sbCod ? `Supabase: ${sbCod}.` : '',
          ].filter(Boolean),
        },
      }
      showToast(sbCod ? `Guardada local + Supabase (${sbCod})` : `Solicitud ${r.data.solicitud.codigo} guardada`)
      await cargarTodo()
    } else {
      state.cotizacionRes = r.data
      render()
    }
  })

  document.getElementById('btn-sb-track-new')?.addEventListener('click', async (e) => {
    const cod = e.currentTarget.dataset.cod
    const tel = (document.getElementById('sol-tel')?.value || '5566').slice(-4)
    const r = await api('/api/supabase/seguimiento', { method: 'POST', body: JSON.stringify({ codigo: cod, ultimos4: tel }) })
    state.seguimientoSbRes = r.data
    openModal(`Seguimiento Supabase · ${cod}`, `<pre class="code-box">${esc(JSON.stringify(r.data, null, 2))}</pre>`)
  })

  document.getElementById('btn-sb-sync')?.addEventListener('click', async () => {
    const r = await api('/api/supabase/sincronizar', { method: 'POST', body: '{}' })
    showToast(r.ok ? `Supabase sincronizado: ${r.data.sincronizados} SKUs` : `Error: ${r.data.error}`)
    await cargarTodo()
  })

  document.getElementById('form-sb-producto')?.addEventListener('submit', (e) => {
    e.preventDefault()
    state.sbProdQuery = document.getElementById('sb-prod-q').value
    state.sbProdBuscado = true
    render()
  })

  document.getElementById('btn-pruebas-precio')?.addEventListener('click', async () => {
    const r = await api('/api/ecommerce/pruebas-precio', { method: 'POST', body: '{}' })
    state.pruebasPrecio = r.data
    showToast(`Pruebas API: ${r.data.aprobadas}/${r.data.total} en verde`)
    render()
  })

  document.querySelectorAll('[data-inv-filtro]').forEach((btn) => {
    btn.addEventListener('click', () => { state.invFiltro = btn.dataset.invFiltro; render() })
  })

  document.getElementById('btn-switch-gerencia')?.addEventListener('click', async () => {
    state.rol = 'gerencia'
    showToast('Rol cambiado a Gerencia · Cartera RFM desbloqueada')
    await cargarTodo()
  })

  document.getElementById('csv-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0]
    if (file) {
      const lbl = document.getElementById('csv-file-label')
      if (lbl) lbl.textContent = file.name
      document.getElementById('csv-texto').value = await file.text()
    }
  })

  document.getElementById('form-csv')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const r = await api('/api/csv/importar', {
      method: 'POST',
      body: JSON.stringify({
        dataset: document.getElementById('csv-dataset').value,
        csvTexto: document.getElementById('csv-texto').value,
      }),
    })
    state.csvRes = r.data
    if (r.ok) showToast(`CSV importado: ${r.data.filas_importadas} filas`)
    await cargarTodo()
  })

  document.getElementById('btn-toggle-jurado')?.addEventListener('click', async () => {
    const actual = state.makeLogs?.config?.modo_jurado_2min
    await api('/api/marketing/config', {
      method: 'POST',
      body: JSON.stringify({ modo_jurado_2min: actual ? 'false' : 'true' }),
    })
    showToast(actual ? 'Modo Producción (120 min)' : 'Modo Jurado (2 min)')
    await cargarTodo()
  })

  document.getElementById('btn-run-sla')?.addEventListener('click', async () => {
    const r = await api('/api/seguimiento/verificar-sla', {
      method: 'POST',
      body: JSON.stringify({ simular_minutos_despues: 2.5 }),
    })
    showToast(`SLA verificado: ${r.data?.avisos_enviados ?? 0} aviso(s) Make`)
    await cargarTodo()
  })

  document.querySelectorAll('.btn-ver-webhook').forEach((btn) => {
    btn.addEventListener('click', () => {
      const log = state.makeLogs?.logs?.[Number(btn.dataset.logIdx)]
      if (!log) return
      openModal(`Webhook Make · ${log.evento}`, `<pre class="code-box">${esc(JSON.stringify(log.payload, null, 2))}</pre>`)
    })
  })
}

function actualizarTabsUi() {
  document.querySelectorAll('[data-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === state.tab)
  })
}

document.querySelectorAll('[data-tab]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    state.tab = btn.dataset.tab
    actualizarTabsUi()
    if (state.tab === 'rfm') {
      await cargarRfmSiCorresponde()
    }
    render()
  })
})

const onRolChange = async (e) => {
  state.rol = e.target.value
  showToast(`Rol activo: ${e.target.options[e.target.selectedIndex].text}`)
  await cargarTodo()
}
document.getElementById('select-rol')?.addEventListener('change', onRolChange)
document.getElementById('select-rol-mobile')?.addEventListener('change', onRolChange)

capturarCampanaDeUrl()
cargarTodo()
