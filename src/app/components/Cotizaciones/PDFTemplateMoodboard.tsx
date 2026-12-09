import type { CSSProperties } from 'react';
import type { Cotizacion, Cliente, Producto, Ajustes } from '../../types';
import { obtenerConfiguracion, normalizarResumenLineas } from '../../utils/configuracionEquipo';
import {
  formatearMoneda,
  formatearFecha,
  calcularTotalesCotizacionServiciosAware,
  totalItemServicio,
} from '../../utils/calculations';
import { decidirLogoEncabezado } from '../../utils/logo';
import { nombreItemCotizacion } from '../../utils/nombreItemCotizacion';

// ─── Design tokens — Moodboard Kit 3.0, variante Light (papel blanco) ─────────
// Acento violeta del kit para barras/rellenos; su "ink" (accent × 0.55) para texto sobre blanco.
const PURPLE = '#A191FF';
const INK = '#59508C';
const TEXTO = '#1F1F1F'; // rgba(0,0,0,0.88): nunca negro puro
const BORDE = '1px solid rgba(0,0,0,0.08)';
const BORDE_FUERTE = '1px solid rgba(0,0,0,0.14)';

// ─── Font size tokens (Sub-bloque 2R-12) ───────────────────────────────────────
const FS_ETIQUETA_MIN = 10;   // Pequeñas/mono: encabezados tabla, pie, meta (mínimo 10px)
const FS_ESPEC_MIN = 11;      // Especificaciones de equipo: etiqueta y valor (mínimo 11px)
const FS_CUERPO_MIN = 13;     // Cuerpo: nombre equipo, cliente, descripción (mínimo 13px)

/** DM Mono — labels, numbers, codes */
const m = (sz: number, op?: number): CSSProperties => ({
  fontFamily: "'DM Mono', 'Courier New', monospace",
  fontSize: sz,
  fontWeight: 500,
  letterSpacing: '0.08em',
  lineHeight: 1.2,
  ...(op !== undefined ? { color: `rgba(0,0,0,${op})` } : {}),
});

/** DM Sans — headings, body text */
const s = (sz: number, w: 400 | 500 | 700 = 400, op?: number): CSSProperties => ({
  fontFamily: "'DM Sans', 'Helvetica Neue', Arial, sans-serif",
  fontSize: sz,
  fontWeight: w,
  lineHeight: 1.3,
  ...(op !== undefined ? { color: `rgba(0,0,0,${op})` } : {}),
});

// ─── Sub-components ───────────────────────────────────────────────────────────

function Divider({ opacity = 0.1, height = 1 }: { opacity?: number; height?: number }) {
  return <div style={{ height, background: `rgba(0,0,0,${opacity})`, flexShrink: 0 }} />;
}

function LogoMarca({ empresa, ajustes, alto }: { empresa: string; ajustes: Ajustes; alto: number }) {
  const logoInfo = decidirLogoEncabezado(ajustes, 'claro');
  const nombre = (
    <span style={{ ...s(alto > 30 ? 17 : 15, 700), color: TEXTO }}>{empresa}</span>
  );
  if (logoInfo.url) {
    const img = (
      <img src={logoInfo.url} alt={empresa} style={{ height: alto, maxWidth: 220, objectFit: 'contain' }} />
    );
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {logoInfo.usarContenedorNegro ? (
          <div style={{ background: TEXTO, borderRadius: 4, padding: '6px 10px', display: 'flex' }}>{img}</div>
        ) : (
          img
        )}
        {logoInfo.mostrarNombre ? nombre : null}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      {ajustes?.logo_url ? (
        <img
          src={ajustes.logo_url}
          alt="Logo"
          style={{ width: alto > 30 ? 26 : 22, height: alto > 30 ? 26 : 22, borderRadius: 3, objectFit: 'contain' }}
        />
      ) : null}
      {nombre}
    </div>
  );
}

function PageHeader({
  empresa,
  tagline,
  ajustes,
  compact = false,
  folio,
}: {
  empresa: string;
  tagline: string;
  ajustes: Ajustes;
  compact?: boolean;
  folio?: string;
}) {
  if (compact) {
    return (
      <header
        style={{
          background: '#fff',
          padding: '18px 40px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: BORDE_FUERTE,
          flexShrink: 0,
        }}
      >
        <LogoMarca empresa={empresa} ajustes={ajustes} alto={26} />
        <span style={{ ...m(FS_ETIQUETA_MIN, 0.4), textTransform: 'uppercase' }}>Cotización {folio}</span>
      </header>
    );
  }

  const tieneLogo = !!decidirLogoEncabezado(ajustes, 'claro').url;
  return (
    <header
      style={{
        background: '#fff',
        padding: '28px 40px 20px',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-end',
        borderBottom: BORDE_FUERTE,
        flexShrink: 0,
      }}
    >
      {/* Brand */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ width: 14, height: 3, background: PURPLE, borderRadius: 1 }} />
        <LogoMarca empresa={empresa} ajustes={ajustes} alto={38} />
        {tagline && !tieneLogo ? (
          <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.5) }}>{tagline}</span>
        ) : null}
      </div>

      {/* Contact */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-end' }}>
        {[ajustes.direccion, ajustes.email, ajustes.telefono, ajustes.sitio_web]
          .filter(Boolean)
          .map((line, i) => (
            <span key={i} style={{ ...s(FS_ETIQUETA_MIN + 1, 400, 0.6) }}>
              {line}
            </span>
          ))}
      </div>
    </header>
  );
}

function PageFooter({
  empresa,
  sitio,
  page,
  total,
  hoy,
}: {
  empresa: string;
  sitio: string;
  page: string;
  total: number;
  hoy: string;
}) {
  return (
    <footer
      style={{
        height: 41,
        borderTop: '1px solid rgba(0,0,0,0.1)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: '0 24px',
        flexShrink: 0,
        background: '#fff',
      }}
    >
      <span style={{ ...s(FS_ETIQUETA_MIN, 700) }}>{sitio || empresa}</span>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <span style={{ ...m(FS_ETIQUETA_MIN, 1), color: 'rgba(0,0,0,0.4)', textTransform: 'uppercase' }}>Generada el {hoy}</span>
        <span style={{ ...m(FS_ETIQUETA_MIN, 1), color: 'rgba(0,0,0,0.4)', textTransform: 'uppercase' }}>{page}</span>
      </div>
      <span style={{ ...s(FS_ETIQUETA_MIN, 700, 0.4) }}>{empresa}</span>
    </footer>
  );
}

// ─── Badge de estado ──────────────────────────────────────────────────────────
const estadoBadgeMap: Record<string, { bg: string; color: string }> = {
  Borrador: { bg: '#F0F0F0', color: '#666666' },
  Enviada:  { bg: '#DEEFFF', color: '#506F8C' },
  Aprobada: { bg: '#DEFFE9', color: '#508C61' },
  Cancelada:{ bg: '#FFDEE2', color: '#8C5057' },
  Pagada:   { bg: '#DEFFE9', color: '#508C61' },
};

// ─── Props ────────────────────────────────────────────────────────────────────
interface PDFTemplateMoodboardProps {
  cotizacion: Cotizacion;
  cliente?: Cliente | null;
  productos: Producto[];
  ajustes: Ajustes;
}

// ─── Main component ───────────────────────────────────────────────────────────
export function PDFTemplateMoodboard({
  cotizacion,
  cliente,
  productos,
  ajustes,
}: PDFTemplateMoodboardProps) {
  // Product lookup map
  const idx = productos.reduce<Record<string, Producto>>((acc, p) => {
    if (p?.id) acc[p.id] = p;
    return acc;
  }, {});

  const totales = calcularTotalesCotizacionServiciosAware(
    cotizacion.items ?? [],
    idx,
    ajustes.iva_por_defecto,
    cotizacion.con_factura !== false,
  );

  const empresa = ajustes.nombre_empresa || 'ideally.';
  const tagline = ajustes.tagline || 'Arte · Diseño · Ingeniería';
  const hoy = formatearFecha(new Date().toISOString());
  const badge = estadoBadgeMap[cotizacion.estado] ?? estadoBadgeMap.Borrador;

  const items = cotizacion.items ?? [];

  // Pre-compute per-row totals
  const itemTotals = items.map((item) => {
    const produto = item.producto_id ? idx[item.producto_id] : undefined;
    const esServicio = produto?.tipo === 'servicio' && !!produto.servicio;

    if (esServicio && produto.servicio) {
      const calc = totalItemServicio(
        item,
        produto,
        cotizacion.con_factura !== false ? ajustes.iva_por_defecto : 0,
      );
      const plan = produto.servicio;
      let precioDisplay = '';
      if (plan.modo === 'unico')       precioDisplay = formatearMoneda(plan.setup_precio ?? 0);
      else if (plan.modo === 'suscripcion') precioDisplay = `${formatearMoneda(plan.recur_precio ?? 0)}/${plan.periodo}`;
      else precioDisplay = `${formatearMoneda(plan.setup_precio ?? 0)} + ${formatearMoneda(plan.recur_precio ?? 0)}/mes`;
      return { total: calc.total, precioDisplay, esServicio: true, produto };
    }

    const base = (item.cantidad ?? 0) * (item.precio_unitario ?? 0);
    const totalConIva = cotizacion.con_factura !== false
      ? base * (1 + ajustes.iva_por_defecto)
      : base;
    return {
      total: totalConIva,
      precioDisplay: formatearMoneda(item.precio_unitario ?? 0),
      esServicio: false,
      produto,
    };
  });

  const srvItems = items.filter((_, i) => itemTotals[i].esServicio);

  // ─── PAGE 1 ────────────────────────────────────────────────────────────────
  const page1: CSSProperties = {
    width: 794,
    minHeight: 1123,
    display: 'flex',
    flexDirection: 'column',
    background: '#fff',
    boxSizing: 'border-box',
  };

  // ─── PAGE 2 ────────────────────────────────────────────────────────────────
  const page2: CSSProperties = {
    ...page1,
    breakBefore: 'page',
    pageBreakBefore: 'always',
  };

  return (
    <div id="pdf-content" style={{ fontFamily: "'DM Sans', sans-serif", color: TEXTO, background: '#fff' }}>

      {/* ══════════════════════ PAGE 1 ══════════════════════ */}
      <div style={page1}>
        <PageHeader empresa={empresa} tagline={tagline} ajustes={ajustes} />

        {/* Content */}
        <div style={{ flex: 1, padding: '36px 40px 28px', display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* ── CLIENT INFO + QUOTE META ── */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 24 }}>

            {/* Bill To */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span style={{ ...m(FS_ETIQUETA_MIN, 0.45), textTransform: 'uppercase' }}>Facturar a</span>
              <span style={{ ...s(15, 700) }}>{cliente?.nombre_razon_social || 'Cliente'}</span>
              {cliente?.nombre_contacto && (
                <span style={{ ...s(FS_CUERPO_MIN, 400, 0.7) }}>Atención: {cliente.nombre_contacto}</span>
              )}
              {(cliente?.ciudad || cliente?.estado) && (
                <span style={{ ...s(FS_CUERPO_MIN, 400, 0.7) }}>
                  {[cliente.ciudad, cliente.estado].filter(Boolean).join(', ')}
                </span>
              )}
              {cliente?.correo && (
                <span style={{ ...s(FS_CUERPO_MIN, 500), color: INK }}>{cliente.correo}</span>
              )}
              {cliente?.telefono && (
                <span style={{ ...s(FS_CUERPO_MIN, 400, 0.7) }}>{cliente.telefono}</span>
              )}
            </div>

            {/* Quote Meta */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-end' }}>
              <span style={{ ...m(FS_ETIQUETA_MIN, 0.45), textTransform: 'uppercase' }}>Cotización</span>
              <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start' }}>
                {/* Número */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                  <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.5) }}>Número</span>
                  <span style={{ ...m(12, 1), color: INK }}>{cotizacion.folio}</span>
                </div>
                {/* Fecha */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.5) }}>Fecha</span>
                  <span style={{ ...s(12, 500) }}>{formatearFecha(cotizacion.fecha)}</span>
                </div>
                {/* Vigencia */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.5) }}>Vigencia</span>
                  <span style={{ ...s(12, 500) }}>{cotizacion.validez_dias} días</span>
                </div>
                {/* Estado */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.5) }}>Estado</span>
                  <span
                    style={{
                      ...m(FS_ETIQUETA_MIN, 1),
                      background: badge.bg,
                      color: badge.color,
                      padding: '4px 8px',
                      borderRadius: 4,
                      textTransform: 'uppercase',
                    }}
                  >
                    {cotizacion.estado}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Descripción del proyecto (si existe) */}
          {cotizacion.descripcion && (
            <div
              style={{
                padding: '12px 16px',
                background: '#F7F6FF',
                borderLeft: `3px solid ${PURPLE}`,
                borderRadius: '0 4px 4px 0',
              }}
            >
              <span style={{ ...s(FS_CUERPO_MIN, 700, 0.8) }}>Proyecto: </span>
              <span style={{ ...s(FS_CUERPO_MIN, 400, 0.75) }}>{cotizacion.descripcion}</span>
            </div>
          )}

          <Divider />

          {/* ── SERVICES TABLE (encabezado repetido en cada hoja al imprimir) ── */}
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ display: 'table-header-group' }}>
              <tr>
                <th style={{ textAlign: 'left', padding: '0 0 12px', fontWeight: 400, borderBottom: `2px solid ${TEXTO}` }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ ...s(14, 700) }}>Servicios / Productos</span>
                    <span style={{ ...m(FS_ETIQUETA_MIN, 0.45), textTransform: 'uppercase' }}>Descripción</span>
                  </div>
                </th>
                {['Cant.', 'Precio Unit.', 'Total'].map((col, ci) => (
                  <th
                    key={col}
                    style={{
                      ...m(FS_ETIQUETA_MIN, 0.45),
                      width: ci === 0 ? 88 : 100,
                      textAlign: 'right',
                      textTransform: 'uppercase',
                      verticalAlign: 'bottom',
                      padding: '0 0 12px 12px',
                      fontWeight: 500,
                      borderBottom: `2px solid ${TEXTO}`,
                    }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => {
                const { total, precioDisplay, esServicio, produto } = itemTotals[i];
                const isLast = i === items.length - 1;
                const celda: CSSProperties = {
                  padding: '13px 0',
                  borderBottom: isLast ? 'none' : '1px solid rgba(0,0,0,0.08)',
                  verticalAlign: 'middle',
                };

                return (
                  <tr key={item.id ?? i} style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                    <td style={celda}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                        {/* Purple dot */}
                        <div style={{ width: 4, height: 4, background: PURPLE, flexShrink: 0, marginTop: 6 }} />

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <span style={{ ...s(FS_CUERPO_MIN, 700) }}>
                        {nombreItemCotizacion(produto, item)}
                      </span>
                      {produto?.descripcion && (
                        <span style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>{produto.descripcion}</span>
                      )}
                      {esServicio && (
                        <span style={{ ...s(FS_ETIQUETA_MIN, 400, 0.6) }}>
                          {item.meses_cobrados ? `• ${item.meses_cobrados} mes(es)` : ''}
                          {item.incluir_setup ? ' • Setup incluido' : ''}
                          {item.asientos_extra ? ` • ${item.asientos_extra} asientos extra` : ''}
                        </span>
                      )}
                      {(() => {
                        const cfg = obtenerConfiguracion(item);
                        const lineas = normalizarResumenLineas(cfg?.resumen_lineas);
                        if (lineas.length === 0) return null;
                        return (
                          <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 3 }}>
                            {lineas.map((linea, idx: number) => (
                              <span key={idx} style={{ ...s(FS_ESPEC_MIN, 400), color: 'rgba(0,0,0,0.85)' }}>
                                <span style={{ fontWeight: 600 }}>{linea.etiqueta}:</span> {linea.valor}
                              </span>
                            ))}
                          </div>
                        );
                      })()}
                    </div>

                      </div>
                    </td>
                    {/* Pricing columns */}
                    <td style={{ ...celda, ...s(FS_ESPEC_MIN, 400, 0.75), width: 88, textAlign: 'right', paddingLeft: 12 }}>
                      {item.cantidad} {item.unidad}
                    </td>
                    <td style={{ ...celda, ...m(FS_ESPEC_MIN, 0.75), width: 100, textAlign: 'right', paddingLeft: 12 }}>
                      {precioDisplay}
                    </td>
                    <td style={{ ...celda, ...m(13, 1), width: 100, textAlign: 'right', paddingLeft: 12 }}>
                      {formatearMoneda(total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* ── RESUMEN DE SERVICIOS ── */}
          {srvItems.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* Purple separator + label */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ height: 2, background: PURPLE }} />
                <span style={{ ...s(13, 700) }}>Resumen de Servicios</span>
              </div>

              {/* Cards row */}
              <div style={{ display: 'flex', gap: 20 }}>
                {srvItems.map((item, i) => {
                  const produto = item.producto_id ? idx[item.producto_id] : undefined;
                  const srv = produto?.servicio;
                  if (!srv) return null;

                  return (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        paddingTop: 12,
                      }}
                    >
                      <div style={{ height: 3, background: PURPLE }} />
                      <span style={{ ...s(10, 700) }}>{nombreItemCotizacion(produto, item)}</span>

                      {srv.modo === 'unico' && (
                        <>
                          <span style={{ ...s(9, 400, 0.55) }}>• Pago único</span>
                          <span style={{ ...s(9, 400, 0.55) }}>• Incluye setup completo</span>
                        </>
                      )}
                      {srv.modo === 'suscripcion' && (
                        <>
                          <span style={{ ...s(9, 400, 0.55) }}>• Servicio de suscripción</span>
                          <span style={{ ...s(9, 400, 0.55) }}>• Periodo: {srv.periodo}</span>
                          <span style={{ ...s(9, 400, 0.55) }}>• Meses contratados: {item.meses_cobrados || 1}</span>
                          {(srv.min_meses ?? 0) > 1 && (
                            <span style={{ ...s(9, 400, 0.55) }}>• Permanencia mínima: {srv.min_meses} meses</span>
                          )}
                        </>
                      )}
                      {srv.modo === 'hibrido' && (
                        <>
                          <span style={{ ...s(9, 400, 0.55) }}>• Servicio híbrido</span>
                          {item.incluir_setup && <span style={{ ...s(9, 400, 0.55) }}>• Incluye setup inicial</span>}
                          <span style={{ ...s(9, 400, 0.55) }}>• Suscripción {srv.periodo}</span>
                          <span style={{ ...s(9, 400, 0.55) }}>• Meses: {item.meses_cobrados || 1}</span>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <PageFooter
          empresa={empresa}
          sitio={ajustes.sitio_web || ''}
          page="1 / 2"
          total={totales.total}
          hoy={hoy}
        />
      </div>

      {/* ══════════════════════ PAGE 2 ══════════════════════ */}
      <div style={page2}>
        <PageHeader
          empresa={empresa}
          tagline={tagline}
          ajustes={ajustes}
          compact
          folio={cotizacion.folio}
        />

        {/* HERO — Total display */}
        <div
          style={{
            background: '#F7F6FF',
            borderTop: '1px solid #E3DEFF',
            borderBottom: '1px solid #E3DEFF',
            padding: '28px 40px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <span style={{ ...m(11, 1), color: INK, textTransform: 'uppercase' }}>
            Total de la Cotización
          </span>
          <span
            style={{
              fontFamily: "'DM Mono', 'Courier New', monospace",
              fontSize: 44,
              fontWeight: 500,
              color: TEXTO,
              letterSpacing: '-0.02em',
              lineHeight: 1,
            }}
          >
            {formatearMoneda(totales.total)}
          </span>
          <span style={{ ...m(FS_ETIQUETA_MIN, 1), color: 'rgba(0,0,0,0.5)', textTransform: 'uppercase' }}>
            MXN · {cotizacion.con_factura !== false ? 'IVA incluido' : 'IVA no incluido'}
          </span>
        </div>

        {/* Content page 2 */}
        <div style={{ flex: 1, padding: '32px 40px', display: 'flex', flexDirection: 'column', gap: 24 }}>

          {/* ── DESGLOSE ── */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ ...s(14, 700), marginBottom: 10 }}>Desglose</span>
            <Divider />

            {items.map((item, i) => {
              const { total, produto } = itemTotals[i];
              return (
                <div key={item.id ?? i}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '11px 0',
                    }}
                  >
                    <span style={{ ...s(FS_ESPEC_MIN, 400, 0.8) }}>{nombreItemCotizacion(produto, item)}</span>
                    <span style={{ ...m(13, 1) }}>{formatearMoneda(total)}</span>
                  </div>
                  <Divider opacity={0.06} />
                </div>
              );
            })}

            {/* Totals block */}
            <Divider opacity={0.88} height={2} />
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 0' }}>
              <span style={{ ...m(FS_ETIQUETA_MIN, 0.7), textTransform: 'uppercase' }}>Subtotal</span>
              <span style={{ ...m(11) }}>{formatearMoneda(totales.subtotal)}</span>
            </div>
            {totales.iva > 0 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0 11px' }}>
                <span style={{ ...m(FS_ETIQUETA_MIN, 0.5), textTransform: 'uppercase' }}>
                  IVA ({(ajustes.iva_por_defecto * 100).toFixed(0)}%)
                </span>
                <span style={{ ...m(11, 0.65) }}>{formatearMoneda(totales.iva)}</span>
              </div>
            )}
            <Divider />
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '11px 0' }}>
              <span style={{ ...m(FS_ETIQUETA_MIN, 1), fontWeight: 700, textTransform: 'uppercase' }}>Total a Pagar</span>
              <span style={{ ...m(14, 1), color: INK, fontWeight: 700 }}>
                {formatearMoneda(totales.total)}
              </span>
            </div>
          </div>

          <Divider />

          {/* ── TÉRMINOS ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ ...s(13, 700) }}>Términos y Condiciones</span>
            {cotizacion.nota ? (
              cotizacion.nota.split('\n').map((line, i) => (
                <span key={i} style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>{line}</span>
              ))
            ) : (
              <>
                <span style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>
                  • Vigencia de la cotización: {cotizacion.validez_dias} días naturales a partir de la fecha de emisión.
                </span>
                <span style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>
                  • Los precios están expresados en pesos mexicanos (MXN)
                  {cotizacion.con_factura !== false ? ' e IVA incluido.' : ' e IVA no incluido.'}
                </span>
                <span style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>
                  • El inicio del proyecto está sujeto a la confirmación de pago del anticipo del 50%.
                </span>
                <span style={{ ...s(FS_ESPEC_MIN, 400, 0.65) }}>
                  • Cualquier trabajo fuera del alcance descrito será cotizado por separado.
                </span>
              </>
            )}
          </div>

          <Divider />

          {/* ── MÉTODOS DE PAGO ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <span style={{ ...s(13, 700) }}>Métodos de Pago</span>
            <div style={{ display: 'flex', gap: 16 }}>
              {[
                {
                  title: 'Transferencia Bancaria',
                  lines: ajustes.cuenta_bancaria
                    ? ['BBVA México', ajustes.cuenta_bancaria]
                    : ['BBVA México', 'Solicitar datos al equipo'],
                },
                {
                  title: 'Tarjeta de Crédito/Débito',
                  lines: ['Visa / Mastercard', 'Link de pago por email'],
                },
                {
                  title: 'Efectivo',
                  lines: [ajustes.direccion || 'En oficina', 'Previa cita'],
                },
              ].map((card) => (
                <div
                  key={card.title}
                  style={{
                    flex: 1,
                    background: '#FAFAFA',
                    border: BORDE,
                    borderRadius: 4,
                    padding: '14px 18px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 7,
                  }}
                >
                  <span style={{ ...s(FS_ESPEC_MIN, 700) }}>{card.title}</span>
                  {card.lines.map((l, i) => (
                    <span key={i} style={{ ...m(FS_ETIQUETA_MIN, 0.6) }}>{l}</span>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* ── THANK YOU ── */}
          <div
            style={{
              background: '#FAFAFA',
              border: BORDE,
              borderRadius: 8,
              padding: '18px 28px',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ height: 3, background: PURPLE, borderRadius: 2 }} />
            <span style={{ ...s(14, 700) }}>¡Gracias por la confianza!</span>
            <span style={{ ...s(FS_ESPEC_MIN, 400, 0.7) }}>
              Estamos listos para arrancar. Para confirmar, escríbenos a{' '}
              <span style={{ color: INK }}>{ajustes.email || 'ventas@ideally.com.mx'}</span>
            </span>
          </div>
        </div>

        <PageFooter
          empresa={empresa}
          sitio={ajustes.sitio_web || ''}
          page="2 / 2"
          total={totales.total}
          hoy={hoy}
        />
      </div>
    </div>
  );
}
