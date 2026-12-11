import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { Button } from '../ui/button';
import { EstilosImpresion, LogoLeolcaImpresion } from '../pdf/impresionTema';
import {
  PlantillaCalidad,
  ResultadoInspeccionCalidad,
  agruparResultadosPorClave,
  claveResultado,
  etiquetaResultado,
  formatearFechaImpresion,
  normalizarConfigPlantilla,
} from './calidadUtils';

interface CalidadImpresionProps {
  plantilla: PlantillaCalidad;
  inspeccion?: {
    folio?: string;
    evaluado_por?: string | null;
    fecha_inicio?: string | null;
    fecha_liberacion?: string | null;
    liberado_por?: string | null;
    nota?: string | null;
  } | null;
  orden?: {
    etiqueta?: string | null;
    cliente_nombre?: string | null;
    modelo?: string | null;
    niv?: string | null;
  } | null;
  resultados?: ResultadoInspeccionCalidad[];
  ajustes?: any;
  enBlanco?: boolean;
  onCerrar: () => void;
}

export function CalidadImpresion({
  plantilla,
  inspeccion,
  orden,
  resultados = [],
  ajustes,
  enBlanco = false,
  onCerrar,
}: CalidadImpresionProps) {
  const config = normalizarConfigPlantilla(plantilla.config);
  const etq = config.etiquetas_resultado;
  const mapaResultados = enBlanco ? new Map() : agruparResultadosPorClave(resultados);
  const grupos = [...(plantilla.grupos || [])].sort((a, b) => a.orden - b.orden);

  const esControlTotal = plantilla.formato === 'control_total';
  const titulo = esControlTotal
    ? 'CONTROL DE CALIDAD TOTAL'
    : 'INSPECCIÓN CONTROL DE CALIDAD DE UNIDAD EN PRODUCTO TERMINADO';

  const nombreEmpresa = ajustes?.nombre_empresa || 'ARMADORA LEOLCA';
  const direccionEmpresa = ajustes?.direccion || 'Carretera Federal Puebla - Tehuacán Km 22, Puebla';
  const telefonoEmpresa = ajustes?.telefono || '';
  const emailEmpresa = ajustes?.email || 'leolcaarmadora100@gmail.com';

  const clienteTexto = enBlanco ? '' : (orden?.cliente_nombre || orden?.etiqueta || '');
  const equipoTexto = enBlanco ? '' : (orden?.modelo || orden?.etiqueta || '');
  const folioTexto = enBlanco ? '' : (inspeccion?.folio || '');
  const nivTexto = enBlanco ? '' : (orden?.niv || '');

  // La vista se abre encima de un Dialog de Radix (inspección / editor, y a veces la hoja del
  // equipo). Mientras ese Dialog está abierto, Radix pone `pointer-events: none` en <body>,
  // bloquea el scroll con rueda/touch fuera de su contenido y cierra el Dialog con un clic
  // "afuera" o con Escape. Como esta vista vive en un portal fuera del Dialog, sin esto los
  // botones (Imprimir / Cerrar) no reciben clics, no se puede desplazar la hoja y un clic
  // aquí cerraría la inspección de abajo.
  const overlayRef = useRef<HTMLDivElement>(null);
  const onCerrarRef = useRef(onCerrar);
  onCerrarRef.current = onCerrar;
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const detener = (e: Event) => e.stopPropagation();
    el.addEventListener('wheel', detener);
    el.addEventListener('touchmove', detener);
    // Radix escucha pointerdown en document para cerrar el Dialog: que no le llegue.
    el.addEventListener('pointerdown', detener);
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCerrarRef.current();
      }
    };
    // Radix escucha Escape en document (captura); window en captura va antes, así que
    // Escape cierra solo esta vista y no la inspección de abajo.
    window.addEventListener('keydown', alTeclear, true);
    return () => {
      el.removeEventListener('wheel', detener);
      el.removeEventListener('touchmove', detener);
      el.removeEventListener('pointerdown', detener);
      window.removeEventListener('keydown', alTeclear, true);
    };
  }, []);

  return createPortal(
    <div
      id="calidad-print-overlay"
      ref={overlayRef}
      style={{ pointerEvents: 'auto' }}
      className="fixed inset-0 z-[100] bg-black/80 overflow-y-auto p-4 sm:p-6"
    >
      <EstilosImpresion />
      <style>{`
        #calidad-print-sheet { max-width: 900px; margin: 0 auto; padding: 24px; }
        @media print {
          /* El contenedor fijo recortaba el formato a una sola hoja: al imprimir fluye normal */
          #calidad-print-overlay { position: static !important; overflow: visible !important; background: transparent !important; padding: 0 !important; }
          body * { visibility: hidden !important; }
          #calidad-print-sheet, #calidad-print-sheet * { visibility: visible !important; }
          #calidad-print-sheet {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
        }
      `}</style>

      {/* Barra de controles (no se imprime) */}
      <div className="print:hidden max-w-[900px] mx-auto mb-3 flex items-center justify-between gap-2 bg-card border border-border rounded-lg p-3">
        <div className="text-sm font-medium text-foreground">
          Vista de impresión ({enBlanco ? 'Formato en blanco' : 'Con datos capturados'})
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => window.print()} size="sm">
            <Printer className="h-4 w-4 mr-2" />
            Imprimir / Guardar PDF
          </Button>
          <Button variant="outline" size="sm" onClick={onCerrar}>
            <X className="h-4 w-4 mr-1" />
            Cerrar
          </Button>
        </div>
      </div>

      {/* Hoja Carta */}
      <div id="calidad-print-sheet" className="imp-hoja">
        {/* Encabezado corporativo */}
        <div className="imp-encabezado">
          <div className="imp-encabezado-izq">
            <LogoLeolcaImpresion />
            <div className="imp-fuerte" style={{ fontSize: 11 }}>{nombreEmpresa}</div>
            <div className="imp-sec" style={{ fontSize: 9.5 }}>{direccionEmpresa}</div>
            {(telefonoEmpresa || emailEmpresa) && (
              <div className="imp-sec" style={{ fontSize: 9.5 }}>
                {[telefonoEmpresa, emailEmpresa].filter(Boolean).join(' · ')}
              </div>
            )}
          </div>
          <div className="imp-encabezado-der" style={{ maxWidth: '55%' }}>
            <div className="imp-titulo" style={{ fontSize: 12.5, textTransform: 'uppercase' }}>{titulo}</div>
          </div>
        </div>

        {/* Metadatos del formato */}
        {esControlTotal ? (
          <table className="imp-tabla imp-rejilla" style={{ marginBottom: 12 }}>
            <tbody>
              <tr>
                <td className="imp-et" style={{ width: '15%' }}>FOLIO</td>
                <td className="imp-mono" style={{ width: '35%' }}>{folioTexto || '\u00A0'}</td>
                <td className="imp-et" style={{ width: '18%' }}>REVISIÓN</td>
                <td style={{ width: '32%' }}>{plantilla.revision_formato || '\u00A0'}</td>
              </tr>
              <tr>
                <td className="imp-et">CLIENTE</td>
                <td>{clienteTexto || '\u00A0'}</td>
                <td className="imp-et">FECHA DE REVISIÓN</td>
                <td className="imp-mono">{formatearFechaImpresion(plantilla.fecha_revision_formato) || '\u00A0'}</td>
              </tr>
              <tr>
                <td className="imp-et">EQUIPO EVALUADO</td>
                <td>{equipoTexto || '\u00A0'}</td>
                <td className="imp-et">EVALUADO POR</td>
                <td>{enBlanco ? '\u00A0' : (inspeccion?.evaluado_por || '\u00A0')}</td>
              </tr>
              <tr>
                <td className="imp-et">FECHA DE INICIO</td>
                <td className="imp-mono">{enBlanco ? '\u00A0' : (formatearFechaImpresion(inspeccion?.fecha_inicio) || '\u00A0')}</td>
                <td className="imp-et">FECHA DE LIBERACIÓN</td>
                <td className="imp-mono">{enBlanco ? '\u00A0' : (formatearFechaImpresion(inspeccion?.fecha_liberacion) || '\u00A0')}</td>
              </tr>
            </tbody>
          </table>
        ) : (
          <>
            <table className="imp-tabla imp-rejilla" style={{ marginBottom: 8 }}>
              <tbody>
                <tr>
                  <td className="imp-et" style={{ width: '15%' }}>FOLIO</td>
                  <td className="imp-mono" style={{ width: '35%' }}>{folioTexto || '\u00A0'}</td>
                  <td className="imp-et" style={{ width: '15%' }}>FECHA</td>
                  <td className="imp-mono" style={{ width: '35%' }}>{enBlanco ? '\u00A0' : (formatearFechaImpresion(inspeccion?.fecha_inicio) || '\u00A0')}</td>
                </tr>
                <tr>
                  <td className="imp-et">CLIENTE</td>
                  <td>{clienteTexto || '\u00A0'}</td>
                  <td className="imp-et">NIP / NIV</td>
                  <td className="imp-mono">{nivTexto || '\u00A0'}</td>
                </tr>
                <tr>
                  <td className="imp-et">EQUIPO</td>
                  <td>{equipoTexto || '\u00A0'}</td>
                  <td className="imp-et">REVISIÓN</td>
                  <td>
                    {[plantilla.revision_formato, formatearFechaImpresion(plantilla.fecha_revision_formato)].filter(Boolean).join(' · ') || '\u00A0'}
                  </td>
                </tr>
              </tbody>
            </table>
            <div className="imp-leyenda">
              <span>PRODUCTO CONFORME ({etq.conforme})</span>
              <span>NO CONFORME ({etq.no_conforme})</span>
              <span>NO APLICA (N/A)</span>
            </div>
          </>
        )}

        {/* Tabla principal */}
        {esControlTotal ? (
          <table className="imp-tabla imp-rejilla" style={{ fontSize: 9.5 }}>
            <thead>
              <tr>
                <th className="imp-centro" style={{ width: '7%' }}>NÚMERO DE ACTIVIDAD</th>
                <th style={{ width: '35%' }}>ACTIVIDAD</th>
                <th className="imp-centro" style={{ width: '15%' }}>COLABORADOR RESPONSABLE</th>
                <th className="imp-centro" style={{ width: '11%' }}>FECHA DE INSPECCIÓN</th>
                <th className="imp-centro" style={{ width: '7%' }}>CONFORMIDAD ({etq.conforme})</th>
                <th className="imp-centro" style={{ width: '7%' }}>NO CONFORMIDAD ({etq.no_conforme})</th>
                <th style={{ width: '18%' }}>OBSERVACIONES</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g, gi) => (
                <React.Fragment key={g.id || gi}>
                  <tr className="imp-grupo calidad-grupo-row">
                    <td colSpan={7}>
                      PROCESO {g.numero_original || g.orden} ({g.nombre})
                    </td>
                  </tr>
                  {[...(g.items || [])]
                    .sort((a, b) => a.orden - b.orden)
                    .map((it, ii) => {
                      const res = it.id ? mapaResultados.get(claveResultado(it.id, 1)) : null;
                      const esConf = !enBlanco && res?.resultado === 'conforme';
                      const esNoConf = !enBlanco && res?.resultado === 'no_conforme';
                      const esNa = !enBlanco && res?.resultado === 'no_aplica';
                      return (
                        <tr key={it.id || ii}>
                          <td className="imp-centro imp-mono">{it.numero}</td>
                          <td>
                            {it.texto}
                            {it.aplica_si ? <span className="imp-sec"> ({it.aplica_si})</span> : null}
                          </td>
                          <td className="imp-centro">
                            {enBlanco ? '\u00A0' : (res?.colaborador || '\u00A0')}
                          </td>
                          <td className="imp-centro imp-mono">
                            {enBlanco ? '\u00A0' : (formatearFechaImpresion(res?.fecha_inspeccion) || '\u00A0')}
                          </td>
                          <td className="imp-centro imp-mono imp-fuerte">
                            {esConf ? etq.conforme : esNa ? 'N/A' : '\u00A0'}
                          </td>
                          <td className="imp-centro imp-mono imp-fuerte">
                            {esNoConf ? etq.no_conforme : '\u00A0'}
                          </td>
                          <td>
                            {enBlanco ? '\u00A0' : (res?.observaciones || '\u00A0')}
                          </td>
                        </tr>
                      );
                    })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="imp-tabla imp-rejilla" style={{ fontSize: 9.5 }}>
            <thead>
              <tr>
                <th className="imp-centro" style={{ width: '6%' }}>No.</th>
                <th style={{ width: '44%' }}>INSPECCIÓN</th>
                {config.unidades.map((uNombre, ui) => (
                  <th key={ui} className="imp-centro" style={{ width: '12%' }}>
                    {config.unidades.length === 1 && uNombre === 'Única'
                      ? `${etq.conforme} / ${etq.no_conforme}`
                      : uNombre.toUpperCase()}
                  </th>
                ))}
                <th>OBSERVACIONES</th>
              </tr>
            </thead>
            <tbody>
              {grupos.map((g, gi) => (
                <React.Fragment key={g.id || gi}>
                  <tr className="imp-grupo calidad-grupo-row">
                    <td colSpan={3 + config.unidades.length}>
                      {g.nombre}
                    </td>
                  </tr>
                  {[...(g.items || [])]
                    .sort((a, b) => a.orden - b.orden)
                    .map((it, ii) => {
                      const obsList: string[] = [];
                      return (
                        <tr key={it.id || ii}>
                          <td className="imp-centro imp-mono">{it.numero}</td>
                          <td>
                            {it.texto}
                            {it.aplica_si ? <span className="imp-sec"> ({it.aplica_si})</span> : null}
                          </td>
                          {config.unidades.map((_, ui) => {
                            const res = it.id ? mapaResultados.get(claveResultado(it.id, ui + 1)) : null;
                            if (!enBlanco && res?.observaciones) obsList.push(res.observaciones);
                            const marca = enBlanco ? '\u00A0' : etiquetaResultado(res?.resultado, config);
                            return (
                              <td key={ui} className="imp-centro imp-mono imp-fuerte">
                                {marca || '\u00A0'}
                              </td>
                            );
                          })}
                          <td>{enBlanco ? '\u00A0' : (obsList.join(' | ') || '\u00A0')}</td>
                        </tr>
                      );
                    })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        )}

        {/* Pie con liberado por y línea de firma */}
        <div className="imp-firmas">
          <div>
            <div className="imp-etiqueta" style={{ marginBottom: 24 }}>
              LIBERADO POR: <span className="imp-mono" style={{ color: '#1F1F1F' }}>{enBlanco ? '' : (inspeccion?.liberado_por || '')}</span>
            </div>
            <div className="imp-firma">NOMBRE Y FIRMA DE QUIEN LIBERA</div>
          </div>
          <div>
            <div className="imp-etiqueta" style={{ marginBottom: 24 }}>
              FECHA DE LIBERACIÓN: <span className="imp-mono" style={{ color: '#1F1F1F' }}>{enBlanco ? '' : (inspeccion?.fecha_liberacion || '')}</span>
            </div>
            <div className="imp-firma">FIRMA DE INSPECCIÓN / CALIDAD</div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
