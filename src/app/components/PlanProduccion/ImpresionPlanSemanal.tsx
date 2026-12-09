import React from 'react';
import { EstilosImpresion, LogoLeolcaImpresion } from '../pdf/impresionTema';
import { PlanTarea, diasDeSemana, etiquetaDia, rangoSemanaTexto, totalesPersonal } from '../../utils/planProduccion';

interface ImpresionPlanSemanalProps {
  areaNombre: string;
  esReparaciones: boolean;
  lunes: string;
  mostrarSabado: boolean;
  frentes: Array<{ id: string; nombre: string }>;
  tareas: PlanTarea[];
}

export function ImpresionPlanSemanal({
  areaNombre,
  esReparaciones,
  lunes,
  mostrarSabado,
  frentes,
  tareas,
}: ImpresionPlanSemanalProps) {
  const dias = diasDeSemana(lunes, { sabado: mostrarSabado });
  const rangoTexto = rangoSemanaTexto(lunes, { sabado: mostrarSabado });
  const totales = totalesPersonal(tareas);

  // Mapa dia -> frenteId -> tareas[]
  const mapa: Record<string, Record<string, PlanTarea[]>> = {};
  for (const t of tareas) {
    if (t.estado === 'cancelada') continue;
    const dia = t.fecha ? t.fecha.split('T')[0] : '';
    if (!dia) continue;
    if (!mapa[dia]) mapa[dia] = {};
    if (!mapa[dia][t.frente_id]) mapa[dia][t.frente_id] = [];
    mapa[dia][t.frente_id].push(t);
  }

  return (
    <div className="impresion-plan-contenedor imp-hoja hidden print:block" style={{ padding: 16 }}>
      <EstilosImpresion pagina="size: letter landscape; margin: 8mm;" />
      <style>{`
        @media print {
          body {
            background: white !important;
          }
          .impresion-plan-contenedor {
            display: block !important;
            padding: 0 !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* Encabezado */}
      <div className="imp-encabezado">
        <div className="imp-encabezado-izq">
          <LogoLeolcaImpresion />
          <h1 className="imp-titulo" style={{ textTransform: 'uppercase' }}>Plan de trabajo {areaNombre}</h1>
        </div>
        <div className="imp-encabezado-der">
          <div className="imp-meta-fila">
            <span className="imp-etiqueta">Fecha</span>
            <span className="imp-meta-valor">{rangoTexto}</span>
          </div>
        </div>
      </div>

      {/* Tabla Cuadrícula */}
      <table className="imp-tabla imp-rejilla" style={{ tableLayout: 'fixed', fontSize: 10 }}>
        <thead>
          <tr>
            <th className="imp-centro" style={{ width: '12%' }}>DÍA</th>
            {frentes.map((f) => (
              <th key={f.id} className="imp-centro" title={f.nombre}>
                {f.nombre}
              </th>
            ))}
            <th className="imp-centro" style={{ width: '7%' }}>TOT</th>
          </tr>
        </thead>
        <tbody>
          {dias.map((dia) => {
            const totDia = totales.porDia[dia] || 0;
            return (
              <tr key={dia} style={{ verticalAlign: 'top' }}>
                {/* Columna Día */}
                <td className="imp-et imp-centro" style={{ verticalAlign: 'top' }}>
                  {etiquetaDia(dia)}
                </td>

                {/* Columnas de cada Frente */}
                {frentes.map((f) => {
                  const tareasCelda = (mapa[dia] && mapa[dia][f.id]) || [];
                  return (
                    <td key={f.id} style={{ verticalAlign: 'top' }}>
                      {tareasCelda.length === 0 ? (
                        <div className="imp-muted imp-centro" style={{ padding: '6px 0' }}>-</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {tareasCelda.map((t, idx) => {
                            const opsTexto = (t.operarios || [])
                              .map((o: any) => (typeof o === 'string' ? o : o.nombre))
                              .filter(Boolean)
                              .join(', ');

                            const matsTexto = (t.materiales || [])
                              .map((m) => `${m.cantidad} ${m.unidad} ${m.descripcion}`)
                              .join('; ');

                            return (
                              <div
                                key={t.id || idx}
                                style={idx > 0 ? { paddingTop: 6, borderTop: '0.5pt dashed rgba(0,0,0,0.25)' } : undefined}
                              >
                                {esReparaciones && t.descripcion && (
                                  <div>
                                    <span className="imp-etiqueta">DESCRIPCIÓN: </span>
                                    <span>{t.descripcion}</span>
                                  </div>
                                )}
                                <div>
                                  <span className="imp-etiqueta">OPERARIO: </span>
                                  <span>{opsTexto || 'Sin asignar'}</span>
                                </div>
                                {t.movilidad && (
                                  <div>
                                    <span className="imp-etiqueta">MOVILIDAD: </span>
                                    <span>{t.movilidad}</span>
                                  </div>
                                )}
                                {matsTexto && (
                                  <div>
                                    <span className="imp-etiqueta">MATERIALES: </span>
                                    <span>{matsTexto}</span>
                                  </div>
                                )}
                                {t.observaciones && (
                                  <div>
                                    <span className="imp-etiqueta">OBS: </span>
                                    <span>{t.observaciones}</span>
                                  </div>
                                )}
                                {t.orden_trabajo && (
                                  <div className="imp-mono imp-sec" style={{ fontSize: 9, textTransform: 'uppercase' }}>
                                    OT: {t.orden_trabajo.nomenclatura_id || t.orden_trabajo.modelo || 'Remolque'}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </td>
                  );
                })}

                {/* Columna TOT */}
                <td className="imp-num imp-centro imp-fuerte" style={{ verticalAlign: 'middle', background: '#FAFAFA' }}>
                  {totDia}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <td className="imp-et imp-centro">TOTAL DE PERSONAL</td>
            {frentes.map((f) => {
              const totFrente = totales.porFrente[f.id] || 0;
              return (
                <td key={f.id} className="imp-num imp-centro">
                  {totFrente}
                </td>
              );
            })}
            <td className="imp-num imp-centro">
              {totales.totalAsignaciones}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
