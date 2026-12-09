import { abrirVentanaImpresion, escaparHtml, logoLeolcaHtml } from '../pdf/impresionTema';
import { formatearCantidadStock, ValeAlmacenItem } from '../../utils/almacenApi';

const TIPO_LABEL: Record<string, string> = {
  traspaso: 'Traspaso entre almacenes',
  salida: 'Salida a equipo',
  apartar: 'Apartado para equipo',
  liberar: 'Liberación de apartado',
};

function fmtFechaHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function armarHtmlValeAlmacen(vale: ValeAlmacenItem): string {
  const tipoTxt = TIPO_LABEL[vale.tipo] || vale.tipo;
  const estadoTxt = vale.estado === 'cancelado' ? 'CANCELADO' : 'ENTREGADO';
  const badgeClass = vale.estado === 'cancelado' ? 'imp-badge imp-badge-warn' : 'imp-badge imp-badge-ok';

  const filasHtml = (vale.lineas || [])
    .map((l, idx) => {
      const aj = Number(l.ajuste_faltante || 0);
      return `
        <tr>
          <td class="imp-num" style="width:36px">${idx + 1}</td>
          <td>${escaparHtml(l.producto_nombre)}</td>
          <td class="imp-mono" style="width:70px">${escaparHtml(l.producto_unidad || 'PZA')}</td>
          <td class="imp-num" style="width:100px">${escaparHtml(formatearCantidadStock(l.cantidad))}</td>
          <td class="imp-num" style="width:110px">${aj > 0 ? `+${escaparHtml(formatearCantidadStock(aj))}` : '—'}</td>
        </tr>`;
    })
    .join('');

  const equipoTxt = vale.equipo_etiqueta
    ? `${vale.equipo_etiqueta}${vale.equipo_nomenclatura && vale.equipo_nomenclatura !== vale.equipo_etiqueta ? ` (${vale.equipo_nomenclatura})` : ''}`
    : vale.equipo_nomenclatura || 'Sin equipo asignado';

  const almacenesTxt = vale.tipo === 'traspaso'
    ? `${vale.almacen_origen_nombre} → ${vale.almacen_destino_nombre || '—'}`
    : vale.almacen_origen_nombre;

  return `
    <div class="imp-hoja">
      <div class="imp-encabezado">
        <div class="imp-marca">
          ${logoLeolcaHtml(22)}
          <div>
            <div class="imp-titulo">VALE DE ALMACÉN</div>
            <div class="imp-subtitulo">${escaparHtml(tipoTxt)}</div>
          </div>
        </div>
        <div class="imp-folio-bloque">
          <div class="imp-folio">${escaparHtml(vale.folio)}</div>
          <div class="${badgeClass}">${estadoTxt}</div>
          <div class="imp-fecha">${escaparHtml(fmtFechaHora(vale.entregado_at || vale.created_at))}</div>
        </div>
      </div>

      <div class="imp-meta-grid">
        <div class="imp-meta-item">
          <div class="imp-meta-label">ALMACÉN${vale.tipo === 'traspaso' ? ' (ORIGEN → DESTINO)' : ''}</div>
          <div class="imp-meta-val">${escaparHtml(almacenesTxt)}</div>
        </div>
        <div class="imp-meta-item">
          <div class="imp-meta-label">EQUIPO</div>
          <div class="imp-meta-val">${escaparHtml(equipoTxt)}</div>
        </div>
        <div class="imp-meta-item">
          <div class="imp-meta-label">ENTREGADO POR</div>
          <div class="imp-meta-val">${escaparHtml(vale.entregado_por_nombre || 'Personal de almacén')}</div>
        </div>
        <div class="imp-meta-item">
          <div class="imp-meta-label">SOLICITADO POR</div>
          <div class="imp-meta-val">${escaparHtml(vale.solicitado_por_texto || '—')}</div>
        </div>
      </div>

      ${vale.notas ? `<div class="imp-nota"><strong>Notas:</strong> ${escaparHtml(vale.notas)}</div>` : ''}
      ${vale.motivo_ajuste ? `<div class="imp-nota imp-nota-warn"><strong>Ajuste por faltante:</strong> ${escaparHtml(vale.motivo_ajuste)}</div>` : ''}
      ${vale.estado === 'cancelado' ? `<div class="imp-nota imp-nota-warn"><strong>Vale cancelado (${escaparHtml(fmtFechaHora(vale.cancelado_at))}):</strong> ${escaparHtml(vale.motivo_cancelacion || 'Sin motivo')}</div>` : ''}

      <table class="imp-tabla">
        <thead>
          <tr>
            <th style="width:36px">#</th>
            <th>MATERIAL / PRODUCTO</th>
            <th style="width:70px">UNIDAD</th>
            <th class="imp-num" style="width:100px">CANTIDAD</th>
            <th class="imp-num" style="width:110px">AJUSTE +</th>
          </tr>
        </thead>
        <tbody>
          ${filasHtml}
        </tbody>
      </table>

      <div class="imp-firmas">
        <div class="imp-firma-box">
          <div class="imp-firma-linea"></div>
          <div class="imp-firma-titulo">ENTREGÓ (ALMACÉN)</div>
          <div class="imp-firma-nombre">${escaparHtml(vale.entregado_por_nombre || '')}</div>
        </div>
        <div class="imp-firma-box">
          <div class="imp-firma-linea"></div>
          <div class="imp-firma-titulo">RECIBIÓ (NOMBRE Y FIRMA)</div>
          <div class="imp-firma-nombre">${escaparHtml(vale.solicitado_por_texto || '')}</div>
        </div>
      </div>
    </div>
  `;
}

const CSS_EXTRA_VALE = `
  .imp-hoja { max-width: 780px; margin: 0 auto; padding: 24px 28px; color: #1F1F1F; font-family: 'DM Sans', sans-serif; }
  .imp-encabezado { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1.5px solid #1F1F1F; padding-bottom: 12px; margin-bottom: 16px; gap: 16px; }
  .imp-marca { display: flex; align-items: center; gap: 12px; }
  .imp-titulo { font-size: 16px; font-weight: 700; letter-spacing: 0.04em; }
  .imp-subtitulo { font-size: 12px; color: #555; margin-top: 2px; }
  .imp-folio-bloque { text-align: right; }
  .imp-folio { font-family: 'DM Mono', monospace; font-size: 16px; font-weight: 700; }
  .imp-fecha { font-size: 11px; color: #555; margin-top: 4px; font-family: 'DM Mono', monospace; }
  .imp-badge { display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: 0.06em; padding: 2px 8px; border-radius: 999px; margin-top: 4px; }
  .imp-badge-ok { background: #E6F6EF; color: #13734A; border: 1px solid #A8DEC6; }
  .imp-badge-warn { background: #FDECEC; color: #B42318; border: 1px solid #F5B5B5; }
  .imp-meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px 18px; margin-bottom: 14px; padding: 10px 12px; border: 1px solid #DDD; border-radius: 6px; background: #FAFAFA; }
  .imp-meta-label { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; color: #666; }
  .imp-meta-val { font-size: 12.5px; font-weight: 500; margin-top: 2px; }
  .imp-nota { font-size: 12px; padding: 8px 10px; border: 1px solid #DDD; border-radius: 5px; margin-bottom: 10px; background: #FAFAFA; }
  .imp-nota-warn { background: #FFF8EB; border-color: #EBC374; color: #7A4F01; }
  .imp-tabla { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }
  .imp-tabla th { text-align: left; font-size: 10px; letter-spacing: 0.06em; color: #555; border-bottom: 1.5px solid #1F1F1F; padding: 7px 6px; }
  .imp-tabla td { border-bottom: 1px solid #E5E5E5; padding: 7px 6px; }
  .imp-num { text-align: right !important; font-family: 'DM Mono', monospace; }
  .imp-mono { font-family: 'DM Mono', monospace; }
  .imp-firmas { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 56px; }
  .imp-firma-box { text-align: center; }
  .imp-firma-linea { border-bottom: 1px solid #1F1F1F; height: 28px; margin-bottom: 6px; }
  .imp-firma-titulo { font-size: 10px; font-weight: 700; letter-spacing: 0.06em; color: #444; }
  .imp-firma-nombre { font-size: 11.5px; color: #222; margin-top: 2px; min-height: 16px; }
`;

export function imprimirValeAlmacen(vale: ValeAlmacenItem): boolean {
  return abrirVentanaImpresion({
    titulo: `Vale de Almacén ${vale.folio}`,
    cuerpoHtml: armarHtmlValeAlmacen(vale),
    cssExtra: CSS_EXTRA_VALE,
  });
}
