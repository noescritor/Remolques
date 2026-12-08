import React from 'react';
import { Document, Page, Text, View, pdf } from '@react-pdf/renderer';
import {
  pdfBase as st,
  EncabezadoPdf,
  PiePdf,
  SeccionPdf,
  TarjetaCifraPdf,
  TablaPdf,
  PastillaPdf,
  acentoEstado,
  COLOR,
} from '../pdf/pdfTema';
import { formatearMonedaDe } from '../../utils/cuentasPorPagar';
import {
  PeriodoRapidoCxp,
  etiquetaPeriodoConFechas,
  formatearFechaCortaCxp,
  sanitizarNombreArchivoPdf,
} from '../../utils/periodosCxp';
import { construirDatosProveedor, construirSeccionesGeneral } from '../../utils/cxpReporteFilas';

export interface EmpresaPdfInfo {
  nombre?: string | null;
  rfc?: string | null;
}

export interface FiltrosPdfInfo {
  periodo: PeriodoRapidoCxp;
  desde: string;
  hasta: string;
  moneda?: string;
  estado_fiscal?: string;
  busqueda?: string;
  proveedor_nombre?: string;
}

// Estilos: tema PDF compartido (Moodboard Kit 3.0, variante Light) — components/pdf/pdfTema.tsx

export function describirFiltros(filtros: FiltrosPdfInfo): string {
  const partes: string[] = [];
  if (filtros.moneda && filtros.moneda !== 'todas') partes.push(`Moneda: ${filtros.moneda}`);
  if (filtros.estado_fiscal && filtros.estado_fiscal !== 'todos') {
    partes.push(`Estado fiscal: ${filtros.estado_fiscal}`);
  }
  if (filtros.busqueda && filtros.busqueda.trim()) partes.push(`Búsqueda: "${filtros.busqueda.trim()}"`);
  if (filtros.proveedor_nombre) partes.push(`Proveedor: ${filtros.proveedor_nombre}`);
  return partes.length > 0 ? partes.join(' · ') : 'Sin filtros adicionales';
}

// ── Piezas de tabla ──

type Alineacion = 'izq' | 'der' | 'centro';

function Th({ children, ancho, al = 'izq' }: { children: React.ReactNode; ancho: string; al?: Alineacion }) {
  return <Text style={[st.th, st[al], { width: ancho }]}>{children}</Text>;
}

const alinear = (al: Alineacion) => (al === 'der' ? 'right' : al === 'centro' ? 'center' : 'left');

/** Celda de cifra: valor principal en mono y, opcional, una línea secundaria gris (sans). */
function CeldaCifra({
  valor,
  sub,
  ancho,
  fuerte = false,
  al = 'der',
}: {
  valor: string;
  sub?: string | null;
  ancho: string;
  fuerte?: boolean;
  al?: Alineacion;
}) {
  return (
    <View style={[st[al], { width: ancho }]}>
      <Text style={[st.mono, { textAlign: alinear(al) }, fuerte ? { fontWeight: 500 } : {}]}>{valor}</Text>
      {sub ? <Text style={[st.muted, { textAlign: alinear(al) }]}>{sub}</Text> : null}
    </View>
  );
}

const guion = '—';

/** Fechas en DM Mono siempre en mayúsculas (02-NOV-2026). */
function fecha(v: string | null | undefined): string {
  return formatearFechaCortaCxp(v).toUpperCase();
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// ── 1. PDF GENERAL (todos los proveedores, separado por moneda) ──

export interface CxpReporteGeneralPDFProps {
  data: any;
  empresa: EmpresaPdfInfo;
  filtros: FiltrosPdfInfo;
  generadoPor: string;
  generadoEn: string;
}

const W = {
  prov: '19%',
  compradas: '11%',
  pag: '5%',
  abon: '5%',
  spag: '5%',
  canc: '5%',
  pagos: '11%',
  notas: '8%',
  pedidos: '6%',
  inicial: '8.5%',
  debe: '9.5%',
  favor: '7%',
};

function FilaGeneralPdf({ f, mon, total = false }: { f: any; mon: any; total?: boolean }) {
  return (
    <View style={total ? st.totalFila : st.tdFila} wrap={false}>
      {total ? (
        <Text style={[st.th, st.izq, { width: W.prov, color: COLOR.texto }]}>Total {mon}</Text>
      ) : (
        <View style={[st.izq, { width: W.prov }]}>
          <Text style={st.medio}>{f.proveedor}</Text>
          {f.rfc ? <Text style={[st.mono, st.muted]}>{f.rfc}</Text> : null}
        </View>
      )}
      <CeldaCifra
        ancho={W.compradas}
        valor={formatearMonedaDe(f.total_facturado || 0, mon)}
        sub={plural(f.num_facturas || 0, 'factura', 'facturas')}
        fuerte={total}
      />
      <CeldaCifra ancho={W.pag} al="centro" valor={String(f.facturas_pagadas ?? 0)} fuerte={total} />
      <CeldaCifra ancho={W.abon} al="centro" valor={String(f.facturas_con_abono ?? 0)} fuerte={total} />
      <CeldaCifra ancho={W.spag} al="centro" valor={String(f.facturas_sin_pagar ?? 0)} fuerte={total} />
      <CeldaCifra ancho={W.canc} al="centro" valor={String(f.facturas_canceladas ?? 0)} fuerte={total} />
      <CeldaCifra
        ancho={W.pagos}
        valor={formatearMonedaDe(f.total_pagado || 0, mon)}
        sub={plural(f.num_pagos ?? 0, 'pago', 'pagos')}
        fuerte={total}
      />
      <CeldaCifra
        ancho={W.notas}
        valor={total || (f.total_notas_credito || 0) > 0 ? formatearMonedaDe(f.total_notas_credito || 0, mon) : guion}
        sub={(f.num_notas_credito ?? 0) > 0 ? plural(f.num_notas_credito, 'nota', 'notas') : null}
        fuerte={total}
      />
      <CeldaCifra ancho={W.pedidos} al="centro" valor={String(f.pedidos ?? 0)} fuerte={total} />
      <CeldaCifra ancho={W.inicial} valor={formatearMonedaDe(f.saldo_inicial || 0, mon)} fuerte={total} />
      <CeldaCifra ancho={W.debe} valor={formatearMonedaDe(f.debe_al_corte || 0, mon)} fuerte />
      <CeldaCifra
        ancho={W.favor}
        valor={total || (f.saldo_a_favor || 0) > 0 ? formatearMonedaDe(f.saldo_a_favor || 0, mon) : guion}
        fuerte={total}
      />
    </View>
  );
}

export function CxpReporteGeneralPDF({
  data,
  empresa,
  filtros,
  generadoPor,
  generadoEn,
}: CxpReporteGeneralPDFProps) {
  const proveedoresAll: any[] = Array.isArray(data?.proveedores) ? data.proveedores : [];
  // Mismas filas que el Excel general (utils/cxpReporteFilas.ts)
  const secciones = construirSeccionesGeneral(data, filtros);
  const periodoTexto = etiquetaPeriodoConFechas(filtros.periodo, filtros.desde, filtros.hasta);

  return (
    <Document title={`Reporte CxP Proveedores ${filtros.desde} a ${filtros.hasta}`}>
      <Page size="LETTER" orientation="landscape" style={st.paginaHorizontal}>
        <EncabezadoPdf
          empresa={empresa?.nombre}
          titulo="Cuentas por pagar por proveedor"
          subtitulo={periodoTexto}
          lineas={[`Filtros: ${describirFiltros(filtros)}`, empresa?.rfc ? `RFC ${empresa.rfc}` : null]}
          meta={[
            { etiqueta: 'Generado', valor: generadoEn },
            { etiqueta: 'Por', valor: generadoPor || 'Usuario' },
            { etiqueta: 'Proveedores', valor: String(proveedoresAll.length) },
          ]}
        />

        {/* Resumen por moneda */}
        <View style={st.tarjetas} wrap={false}>
          {secciones.map(({ moneda: mon, filas, totales: tot }, i) => (
            <React.Fragment key={`res-${mon}`}>
              <TarjetaCifraPdf
                etiqueta={`Debe al corte ${mon}`}
                valor={formatearMonedaDe(tot.debe_al_corte || 0, mon)}
                sub={plural(filas.length, 'proveedor', 'proveedores')}
                acento="violeta"
              />
              <TarjetaCifraPdf
                etiqueta={`Compras ${mon}`}
                valor={formatearMonedaDe(tot.total_facturado || 0, mon)}
                sub={plural(tot.num_facturas || 0, 'factura', 'facturas')}
              />
              <TarjetaCifraPdf
                etiqueta={`Pagos ${mon}`}
                valor={formatearMonedaDe(tot.total_pagado || 0, mon)}
                sub={plural(tot.num_pagos ?? 0, 'pago', 'pagos')}
                ultima={i === secciones.length - 1}
              />
            </React.Fragment>
          ))}
        </View>
        <Text style={[st.muted, { marginBottom: 2 }]}>Cada moneda se reporta por separado, sin conversión.</Text>

        {secciones.map(({ moneda: mon, filas, totales: tot }) => (
          <TablaPdf
            key={mon}
            titulo={
              <SeccionPdf titulo={`Proveedores en ${mon}`} detalle={plural(filas.length, 'proveedor', 'proveedores')} />
            }
            encabezado={
              <View style={st.thFila}>
                <Th ancho={W.prov}>Proveedor</Th>
                <Th ancho={W.compradas} al="der">Compradas</Th>
                <Th ancho={W.pag} al="centro">Pag.</Th>
                <Th ancho={W.abon} al="centro">Abon.</Th>
                <Th ancho={W.spag} al="centro">S/pag</Th>
                <Th ancho={W.canc} al="centro">Canc.</Th>
                <Th ancho={W.pagos} al="der">Pagos periodo</Th>
                <Th ancho={W.notas} al="der">Notas créd.</Th>
                <Th ancho={W.pedidos} al="centro">Ped.</Th>
                <Th ancho={W.inicial} al="der">Saldo inicial</Th>
                <Th ancho={W.debe} al="der">Debe al corte</Th>
                <Th ancho={W.favor} al="der">A favor</Th>
              </View>
            }
            vacio={<Text style={st.vacio}>Sin movimientos en {mon} para el periodo seleccionado.</Text>}
            filas={filas.map((p) => <FilaGeneralPdf key={`${p.proveedor_id}-${mon}`} f={p} mon={mon} />)}
            total={<FilaGeneralPdf f={tot} mon={mon} total />}
          />
        ))}

        <PiePdf texto={`${empresa?.nombre || 'Empresa'} · Cuentas por pagar · ${periodoTexto}`} />
      </Page>
    </Document>
  );
}

// ── 2. PDF DEL PROVEEDOR (detalle completo + movimientos hasta Debe al corte) ──

export interface CxpReporteProveedorPDFProps {
  detalle: any;
  empresa: EmpresaPdfInfo;
  filtros: FiltrosPdfInfo;
  generadoPor: string;
  generadoEn: string;
}

export function CxpReporteProveedorPDF({
  detalle,
  empresa,
  filtros,
  generadoPor,
  generadoEn,
}: CxpReporteProveedorPDFProps) {
  const prov = detalle?.proveedor || {};
  // Mismas filas que el Excel del proveedor (utils/cxpReporteFilas.ts)
  const datos = construirDatosProveedor(detalle);
  const { facturas, pagos, pedidos, notas, devoluciones } = datos;
  const periodoTexto = etiquetaPeriodoConFechas(filtros.periodo, filtros.desde, filtros.hasta);

  const meta = [
    { etiqueta: 'Generado', valor: generadoEn },
    { etiqueta: 'Por', valor: generadoPor || 'Usuario' },
    { etiqueta: 'Crédito', valor: `${prov.dias_credito ?? 0} días` },
  ];
  if (detalle?.facturas_canceladas > 0) {
    meta.push({ etiqueta: 'Canceladas', valor: String(detalle.facturas_canceladas) });
  }

  return (
    <Document title={`CxP ${prov.nombre || 'Proveedor'} ${filtros.desde} a ${filtros.hasta}`}>
      <Page size="LETTER" orientation="portrait" style={st.paginaVertical}>
        <EncabezadoPdf
          empresa={empresa?.nombre}
          titulo={prov.nombre || 'Proveedor'}
          subtitulo={`Estado de cuenta de proveedor · ${periodoTexto}`}
          lineas={[prov.rfc ? `RFC ${prov.rfc}` : null, `Filtros: ${describirFiltros(filtros)}`]}
          meta={meta}
        />

        {/* Resumen por moneda */}
        {datos.resumen.map((r) => {
          const mon = r.moneda;
          return (
            <View key={`res-${mon}`} wrap={false}>
              <SeccionPdf titulo={`Resumen ${mon}`} />
              <View style={st.tarjetas}>
                <TarjetaCifraPdf
                  etiqueta="Debe al corte"
                  valor={formatearMonedaDe(r.debe_al_corte, mon)}
                  sub={`Inicial ${formatearMonedaDe(r.saldo_inicial || 0, mon)} · A favor ${formatearMonedaDe(r.saldo_a_favor || 0, mon)}`}
                  acento="violeta"
                />
                <TarjetaCifraPdf
                  etiqueta="Compras"
                  valor={formatearMonedaDe(r.total_facturado || 0, mon)}
                  sub={plural(r.num_facturas, 'factura', 'facturas')}
                />
                <TarjetaCifraPdf
                  etiqueta="Pagos en periodo"
                  valor={formatearMonedaDe(r.total_pagado || 0, mon)}
                  sub={`${plural(r.num_pagos, 'pago', 'pagos')} · Notas ${formatearMonedaDe(r.total_notas_credito || 0, mon)}`}
                />
                <TarjetaCifraPdf
                  etiqueta="Pagadas / abono / sin pagar"
                  valor={`${r.facturas_pagadas} / ${r.facturas_con_abono} / ${r.facturas_sin_pagar}`}
                  sub={`Canceladas: ${r.facturas_canceladas}`}
                  ultima
                />
              </View>
            </View>
          );
        })}

        {/* Facturas del periodo */}
        <TablaPdf
          titulo={<SeccionPdf titulo="Facturas del periodo" detalle={`${facturas.length}`} />}
          encabezado={
            <View style={st.thFila}>
              <Th ancho="10%">Folio</Th>
              <Th ancho="17%">UUID</Th>
              <Th ancho="11.5%" al="centro">Emisión</Th>
              <Th ancho="11.5%" al="centro">Vence</Th>
              <Th ancho="12%" al="der">Importe</Th>
              <Th ancho="12%" al="der">Pagado</Th>
              <Th ancho="12%" al="der">Saldo</Th>
              <Th ancho="14%" al="centro">Estado</Th>
            </View>
          }
          vacio={<Text style={st.vacio}>Sin facturas emitidas en el periodo.</Text>}
          filas={facturas.map((f) => (
            <View key={f.id} style={st.tdFila} wrap={false}>
              <Text style={[st.mono, st.izq, { width: '10%', fontWeight: 500 }]}>{f.folio || guion}</Text>
              <Text style={[st.mono, st.muted, st.izq, { width: '17%', fontSize: 5.8 }]}>
                {f.uuid_fiscal ? String(f.uuid_fiscal).slice(0, 22).toUpperCase() : 'SIN UUID'}
              </Text>
              <Text style={[st.mono, st.centro, { width: '11.5%' }]}>{fecha(f.emision)}</Text>
              <Text style={[st.mono, st.centro, { width: '11.5%' }]}>{fecha(f.vencimiento)}</Text>
              <CeldaCifra ancho="12%" valor={formatearMonedaDe(f.importe || 0, f.moneda || 'MXN')} />
              <CeldaCifra ancho="12%" valor={formatearMonedaDe(f.pagado || 0, f.moneda || 'MXN')} />
              <CeldaCifra ancho="12%" valor={formatearMonedaDe(f.saldo || 0, f.moneda || 'MXN')} fuerte />
              <View style={{ width: '14%' }}>
                <PastillaPdf texto={f.estado || guion} acento={acentoEstado(f.estado)} />
              </View>
            </View>
          ))}
        />

        {/* Pagos del periodo */}
        <TablaPdf
          titulo={<SeccionPdf titulo="Pagos del periodo" detalle={`${pagos.length}`} />}
          encabezado={
            <View style={st.thFila}>
              <Th ancho="11%" al="centro">Fecha</Th>
              <Th ancho="14%" al="der">Monto</Th>
              <Th ancho="13%" al="centro">Método</Th>
              <Th ancho="16%">Referencia</Th>
              <Th ancho="15%">Recibió</Th>
              <Th ancho="31%">Aplicado a facturas</Th>
            </View>
          }
          vacio={<Text style={st.vacio}>Sin pagos registrados en el periodo.</Text>}
          filas={pagos.map((p) => (
            <View key={p.id} style={st.tdFila} wrap={false}>
              <Text style={[st.mono, st.centro, { width: '11%' }]}>{fecha(p.fecha)}</Text>
              <CeldaCifra ancho="14%" valor={formatearMonedaDe(p.monto || 0, p.moneda || 'MXN')} fuerte />
              <Text style={[st.centro, { width: '13%' }]}>{p.metodo}</Text>
              <Text style={[st.izq, { width: '16%' }]}>{p.referencia}</Text>
              <Text style={[st.izq, { width: '15%' }]}>{p.recibio}</Text>
              <Text style={[st.izq, st.sec, { width: '31%', fontSize: 7 }]}>{p.aplicado}</Text>
            </View>
          ))}
        />

        {/* Pedidos (órdenes de compra) del periodo */}
        <TablaPdf
          titulo={<SeccionPdf titulo="Pedidos (órdenes de compra)" detalle={`${pedidos.length}`} />}
          encabezado={
            <View style={st.thFila}>
              <Th ancho="14%">Folio</Th>
              <Th ancho="11%" al="centro">Fecha</Th>
              <Th ancho="13%" al="centro">Estado</Th>
              <Th ancho="37%">Partidas</Th>
              <Th ancho="25%">Facturas ligadas</Th>
            </View>
          }
          vacio={<Text style={st.vacio}>Sin pedidos registrados en el periodo.</Text>}
          filas={pedidos.map((ped) => (
            <View key={ped.id} style={st.tdFila} wrap={false}>
              <Text style={[st.mono, st.izq, { width: '14%', fontWeight: 500 }]}>{ped.folio}</Text>
              <Text style={[st.mono, st.centro, { width: '11%' }]}>{fecha(ped.fecha)}</Text>
              <View style={{ width: '13%' }}>
                <PastillaPdf texto={ped.estado || guion} acento={acentoEstado(ped.estado)} />
              </View>
              <Text style={[st.izq, st.sec, { width: '37%', fontSize: 7 }]}>{ped.partidas}</Text>
              <Text style={[st.izq, st.sec, { width: '25%', fontSize: 7 }]}>{ped.facturas}</Text>
            </View>
          ))}
        />

        {/* Notas de crédito y devoluciones */}
        {notas.length === 0 && devoluciones.length === 0 ? (
          <View wrap={false}>
            <SeccionPdf titulo="Notas de crédito y devoluciones" detalle="0" />
            <Text style={st.vacio}>Sin notas de crédito ni devoluciones en el periodo.</Text>
          </View>
        ) : (
          <>
            {notas.length > 0 && (
              <TablaPdf
                titulo={<SeccionPdf titulo="Notas de crédito" detalle={`${notas.length}`} />}
                encabezado={
                  <View style={st.thFila}>
                    <Th ancho="13%" al="centro">Fecha</Th>
                    <Th ancho="17%">Folio / tipo</Th>
                    <Th ancho="48%">Motivo / UUID</Th>
                    <Th ancho="22%" al="der">Importe</Th>
                  </View>
                }
                filas={notas.map((nc) => (
                  <View key={nc.id} style={st.tdFila} wrap={false}>
                    <Text style={[st.mono, st.centro, { width: '13%' }]}>{fecha(nc.fecha)}</Text>
                    <Text style={[st.izq, { width: '17%' }]}>{nc.folio}</Text>
                    <Text style={[st.izq, st.sec, { width: '48%', fontSize: 7 }]}>{nc.motivo}</Text>
                    <CeldaCifra ancho="22%" valor={formatearMonedaDe(nc.importe || 0, nc.moneda || 'MXN')} fuerte />
                  </View>
                ))}
              />
            )}
            {devoluciones.length > 0 && (
              <TablaPdf
                titulo={<SeccionPdf titulo="Devoluciones" detalle={`${devoluciones.length}`} />}
                encabezado={
                  <View style={st.thFila}>
                    <Th ancho="13%" al="centro">Fecha</Th>
                    <Th ancho="17%" al="centro">Estado</Th>
                    <Th ancho="48%">Descripción de la devolución</Th>
                    <Th ancho="22%" al="der">Importe</Th>
                  </View>
                }
                filas={devoluciones.map((dv) => (
                  <View key={dv.id} style={st.tdFila} wrap={false}>
                    <Text style={[st.mono, st.centro, { width: '13%' }]}>{fecha(dv.fecha)}</Text>
                    <View style={{ width: '17%' }}>
                      <PastillaPdf texto={dv.estado || guion} acento={acentoEstado(dv.estado)} />
                    </View>
                    <Text style={[st.izq, st.sec, { width: '48%', fontSize: 7 }]}>{dv.descripcion}</Text>
                    <CeldaCifra ancho="22%" valor={formatearMonedaDe(dv.importe || 0, dv.moneda || 'MXN')} fuerte />
                  </View>
                ))}
              />
            )}
          </>
        )}

        {/* Movimientos cronológicos por moneda, terminando en Debe al corte */}
        {datos.movimientos.map(({ moneda: mon, filas: movs, debe_al_corte: saldoCorte }) => (
          <TablaPdf
            key={`movs-${mon}`}
            titulo={<SeccionPdf titulo={`Movimientos en orden de fecha (${mon})`} detalle={`${movs.length}`} />}
            encabezado={
              <View style={st.thFila}>
                <Th ancho="12%" al="centro">Fecha</Th>
                <Th ancho="17%">Referencia</Th>
                <Th ancho="35%">Concepto</Th>
                <Th ancho="12%" al="der">Cargo (+)</Th>
                <Th ancho="12%" al="der">Abono (−)</Th>
                <Th ancho="12%" al="der">Saldo</Th>
              </View>
            }
            vacio={<Text style={st.vacio}>Sin movimientos en {mon}.</Text>}
            filas={movs.map((mv, idx) => (
              <View key={`${mon}-${idx}`} style={st.tdFila} wrap={false}>
                <Text style={[st.mono, st.centro, { width: '12%' }]}>{fecha(mv.fecha)}</Text>
                <Text style={[st.mono, st.izq, { width: '17%' }]}>{String(mv.referencia || guion).toUpperCase()}</Text>
                <Text style={[st.izq, { width: '35%' }]}>{mv.concepto}</Text>
                <CeldaCifra ancho="12%" valor={mv.cargo > 0 ? formatearMonedaDe(mv.cargo, mon) : guion} />
                <CeldaCifra ancho="12%" valor={mv.abono > 0 ? formatearMonedaDe(mv.abono, mon) : guion} />
                <CeldaCifra ancho="12%" valor={formatearMonedaDe(mv.saldo, mon)} fuerte />
              </View>
            ))}
            total={
              <View style={st.totalFila} wrap={false}>
                <Text style={[st.th, st.izq, { width: '88%', color: COLOR.texto }]}>Debe al corte ({mon})</Text>
                <CeldaCifra ancho="12%" valor={formatearMonedaDe(saldoCorte, mon)} fuerte />
              </View>
            }
          />
        ))}

        <PiePdf texto={`${empresa?.nombre || 'Empresa'} · ${prov.nombre || 'Proveedor'} · ${periodoTexto}`} />
      </Page>
    </Document>
  );
}

// ── Helpers de descarga (nunca descargan un PDF vacío) ──

function dispararDescargaBlob(blob: Blob, nombreArchivo: string) {
  if (!blob || blob.size === 0) {
    throw new Error('El PDF generado está vacío. Intenta nuevamente.');
  }
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
}

export async function descargarPdfGeneralCxp(props: CxpReporteGeneralPDFProps): Promise<string> {
  const blob = await pdf(<CxpReporteGeneralPDF {...props} />).toBlob();
  const nombre = `CxP_proveedores_${props.filtros.desde}_${props.filtros.hasta}.pdf`;
  dispararDescargaBlob(blob, nombre);
  return nombre;
}

export async function descargarPdfProveedorCxp(props: CxpReporteProveedorPDFProps): Promise<string> {
  const blob = await pdf(<CxpReporteProveedorPDF {...props} />).toBlob();
  const slug = sanitizarNombreArchivoPdf(props.detalle?.proveedor?.nombre || 'proveedor');
  const nombre = `CxP_${slug}_${props.filtros.desde}_${props.filtros.hasta}.pdf`;
  dispararDescargaBlob(blob, nombre);
  return nombre;
}
