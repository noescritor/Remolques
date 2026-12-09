import { EstilosImpresion, LogoLeolcaImpresion } from '../pdf/impresionTema';
import { CompraProveedor, Proveedor, Producto } from '../../types';
import { formatearMoneda, formatearFecha } from '../../utils/calculations';

interface CompraPDFTemplateProps {
  compra: CompraProveedor;
  proveedor?: Proveedor;
  productosLookup: Record<string, Producto>;
}

export function CompraPDFTemplate({ compra, proveedor, productosLookup }: CompraPDFTemplateProps) {
  return (
    <div className="imp-hoja" style={{ width: '210mm', minHeight: '297mm', padding: 32, margin: '0 auto', position: 'relative', fontSize: 12 }}>
      <EstilosImpresion />
      {/* Header */}
      <div className="imp-encabezado" style={{ paddingBottom: 16, marginBottom: 20 }}>
        <div className="imp-encabezado-izq">
          <LogoLeolcaImpresion />
          <h1 className="imp-titulo" style={{ fontSize: 20, textTransform: 'uppercase' }}>Orden de compra</h1>
          <div className="imp-meta-fila">
            <span className="imp-etiqueta">Folio</span>
            <span className="imp-meta-valor" style={{ marginLeft: 6 }}>{compra.folio}</span>
          </div>
          <div className="imp-meta-fila">
            <span className="imp-etiqueta">Fecha</span>
            <span className="imp-meta-valor" style={{ marginLeft: 6 }}>{formatearFecha(compra.fecha)}</span>
          </div>
        </div>
        <div className="imp-encabezado-der">
          <h2 className="imp-fuerte" style={{ fontSize: 13 }}>Tu Empresa de Remolques</h2>
          <p className="imp-sec" style={{ marginTop: 3 }}>Av. Industrial 123</p>
          <p className="imp-sec">Monterrey, N.L., México</p>
        </div>
      </div>

      {/* Proveedor Info */}
      <div style={{ marginBottom: 20, padding: 14, background: '#FAFAFA', border: '0.5pt solid rgba(0,0,0,0.08)', borderRadius: 4 }}>
        <h3 className="imp-etiqueta" style={{ marginBottom: 4 }}>Datos del proveedor</h3>
        <p className="imp-fuerte" style={{ fontSize: 14 }}>{proveedor ? proveedor.nombre : 'Proveedor no asignado'}</p>
        {proveedor && (
          <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }} className="imp-sec">
            {proveedor.telefono && <p><span className="imp-etiqueta">Tel: </span>{proveedor.telefono}</p>}
            {proveedor.dias_credito > 0 && <p><span className="imp-etiqueta">Términos: </span>{proveedor.dias_credito} días de crédito</p>}
          </div>
        )}
      </div>

      {/* Items */}
      <table className="imp-tabla" style={{ marginBottom: 20 }}>
        <thead>
          <tr>
            <th className="imp-centro" style={{ width: 64 }}>Cant.</th>
            <th>Descripción / Material</th>
            <th className="imp-num" style={{ width: 120 }}>Precio unit.</th>
            <th className="imp-num" style={{ width: 120 }}>Importe</th>
          </tr>
        </thead>
        <tbody>
          {compra.items?.map((item, i) => {
            const material = productosLookup[item.material_id];
            const importe = item.cantidad * item.costo_unitario;
            return (
              <tr key={i}>
                <td className="imp-centro imp-mono" style={{ padding: '8px 5px' }}>{item.cantidad}</td>
                <td style={{ padding: '8px 5px' }}>
                  <p className="imp-fuerte">{material?.nombre || 'Material Desconocido'}</p>
                </td>
                <td className="imp-num" style={{ padding: '8px 5px' }}>{formatearMoneda(item.costo_unitario)}</td>
                <td className="imp-num" style={{ padding: '8px 5px' }}>{formatearMoneda(importe)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* Totals */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 32, breakInside: 'avoid' }}>
        <div style={{ width: 256, display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', borderTop: '1pt solid #1F1F1F', background: '#F7F6FF' }}>
          <span className="imp-etiqueta" style={{ color: '#59508C' }}>Total</span>
          <span className="imp-num" style={{ fontSize: 14, fontWeight: 500 }}>{formatearMoneda(compra.total)}</span>
        </div>
      </div>

      {/* Footer / Condiciones */}
      <div className="imp-pie" style={{ position: 'absolute', bottom: 40, left: 32, right: 32, marginTop: 0, fontSize: 10 }}>
        <p className="imp-etiqueta" style={{ marginBottom: 3 }}>Condiciones e instrucciones</p>
        <p>1. Favor de incluir el número de folio de esta orden en su factura.</p>
        <p>2. El material debe entregarse en las instalaciones indicadas arriba en horario hábil.</p>
      </div>
    </div>
  );
}
