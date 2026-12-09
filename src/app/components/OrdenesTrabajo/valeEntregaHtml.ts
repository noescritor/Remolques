import { escaparHtml as esc, logoLeolcaHtml } from '../pdf/impresionTema';

export interface EntradaValeEntrega {
  orden: any;
  datos: any;
  metricas: { porcentaje_avance: number | string; total_piezas_entregadas: number | string; total_piezas_requeridas: number | string };
  modelo: string;
  faseClaveFiltro?: string;
  ahora?: Date;
}

/** HTML (cuerpo) del vale de entrega de materiales con el tema de impresión compartido. */
export function construirValeEntregaHtml({
  orden,
  datos,
  metricas,
  modelo,
  faseClaveFiltro,
  ahora = new Date(),
}: EntradaValeEntrega): { titulo: string; cuerpoHtml: string } {
  const clienteNombre =
    orden?.cliente?.nombre_razon_social ||
    orden?.cliente?.nombre ||
    orden?.etiqueta ||
    (orden?.origen === 'manual' ? 'Inventario' : '-');
  const lineasFiltradas = (datos?.lineas || []).filter((l: any) => !faseClaveFiltro || l.fase_clave === faseClaveFiltro);
  const nombreFaseFiltro = faseClaveFiltro ? lineasFiltradas[0]?.fase_nombre || faseClaveFiltro : '';
  const faseTitulo = faseClaveFiltro ? ` — Fase: ${nombreFaseFiltro}` : '';

  const filas = lineasFiltradas
    .map((l: any) => {
      const idLin = l.linea_id || l.id;
      const entLinea = (datos?.entregas || []).find((e: any) => e.linea_id === idLin && !e.anulada);
      const faseEquipoPrint = entLinea?.fase_produccion_nombre || entLinea?.fase_produccion?.nombre || '—';
      return `
        <tr>
          <td>${esc(l.fase_nombre || l.fase_clave)}</td>
          <td>${esc(l.descripcion)}</td>
          <td class="imp-num">${esc(l.cantidad_requerida)} ${esc(l.unidad || 'pz')}</td>
          <td class="imp-num">${esc(l.cantidad_entregada)}</td>
          <td class="imp-num">${esc(l.cantidad_pendiente)}</td>
          <td>${esc(l.estado_entrega)}</td>
          <td>${l.ultima_entrega ? `${esc(l.ultima_entrega.operario_nombre)} <span class="imp-mono imp-muted" style="white-space:nowrap">(${esc(l.ultima_entrega.fecha)})</span>` : '-'}</td>
          <td>${esc(faseEquipoPrint)}</td>
        </tr>`;
    })
    .join('');

  const metaFila = (etiqueta: string, valor: string) =>
    `<div class="imp-meta-fila"><span class="imp-etiqueta">${esc(etiqueta)}</span><span class="imp-meta-valor">${esc(valor)}</span></div>`;

  const cuerpoHtml = `
      <div class="imp-hoja" style="padding:0">
        <div class="imp-encabezado">
          <div class="imp-encabezado-izq">
            ${logoLeolcaHtml()}
            <h1 class="imp-titulo">Vale de entrega de materiales y checklist${esc(faseTitulo)}</h1>
            <p class="imp-subtitulo">Cliente: ${esc(clienteNombre)} · Modelo: ${esc(modelo)}</p>
          </div>
          <div class="imp-encabezado-der">
            ${metaFila('Orden de trabajo', String(orden.nomenclatura_id || orden.id))}
            ${metaFila('NIV', String(orden.niv || 'N/A'))}
            ${metaFila('Impresión', `${ahora.toLocaleDateString('es-MX')} ${ahora.toLocaleTimeString('es-MX')}`)}
            ${metaFila('Partidas', String(lineasFiltradas.length))}
            ${metaFila('Avance global', `${metricas.porcentaje_avance}% (${metricas.total_piezas_entregadas} de ${metricas.total_piezas_requeridas} pz)`)}
          </div>
        </div>
        <table class="imp-tabla">
          <thead>
            <tr>
              <th>Fase</th>
              <th>Descripción</th>
              <th class="imp-num">Req.</th>
              <th class="imp-num">Entregado</th>
              <th class="imp-num">Pendiente</th>
              <th>Estado</th>
              <th>Recibió</th>
              <th>Fase del equipo</th>
            </tr>
          </thead>
          <tbody>${filas}</tbody>
        </table>
        <div class="imp-firmas">
          <div class="imp-firma">Entrega (Almacén de Planta)</div>
          <div class="imp-firma">Recibe (Línea de Ensamble)</div>
        </div>
      </div>`;

  return {
    titulo: `Vale de Entrega - Despiece OT ${orden.nomenclatura_id || orden.id}${faseTitulo}`,
    cuerpoHtml,
  };
}
