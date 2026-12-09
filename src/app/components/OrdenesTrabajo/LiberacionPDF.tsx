import React from 'react';
import { OrdenTrabajo } from '../../types';
import { EstilosImpresion, LogoLeolcaImpresion } from '../pdf/impresionTema';

interface LiberacionPDFProps {
  ordenes: OrdenTrabajo[];
}

export function LiberacionPDF({ ordenes }: LiberacionPDFProps) {
  if (ordenes.length === 0) return null;
  const cliente = ordenes[0].cliente;
  const clienteNombre = cliente?.nombre_comercial || cliente?.nombre_razon_social || cliente?.nombre || ordenes[0].etiqueta || 'CLIENTE';
  const today = new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <div className="imp-hoja" style={{ maxWidth: 896, margin: '0 auto', padding: 24, fontSize: 12 }}>
      <EstilosImpresion />
      <div className="imp-encabezado">
        <div className="imp-encabezado-izq">
          <LogoLeolcaImpresion />
          <p className="imp-etiqueta">GRUPO INDUSTRIAL</p>
        </div>
        <div className="imp-encabezado-der" style={{ fontSize: 10 }}>
          <p className="imp-fuerte">REMOLQUES "LEOLCA"</p>
          <p className="imp-sec">FABRICACIÓN DE REMOLQUES</p>
          <p className="imp-sec">San Miguel Ayotla, Ahuazotepec, Puebla</p>
          <p className="imp-sec">armadora_leolca@gmail.com</p>
        </div>
      </div>

      <div style={{ textAlign: 'right', marginBottom: 32 }}>
        <p>San Miguel Ayotla, Ahuazotepec, Puebla a {today}</p>
      </div>

      <div style={{ marginBottom: 24, textAlign: 'justify', lineHeight: 1.6 }}>
        El C. <strong>{clienteNombre}</strong> recibe de <strong>ARMADORA LEOLCA S.A. DE C.V.</strong> las siguientes unidades:
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
        {ordenes.map((orden) => {
          const caracteristicas = orden.caracteristicas || {};
          return (
            <table key={orden.id} className="imp-tabla imp-rejilla" style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
              <tbody>
                <tr>
                  <td className="imp-et" style={{ width: '34%' }}>SEMI-REMOLQUE TIPO:</td>
                  <td style={{ textTransform: 'uppercase' }}>{caracteristicas.descripcion_corta || 'REMOLQUE'}</td>
                </tr>
                <tr>
                  <td className="imp-et">NÚMERO DE IDENTIFICACIÓN VEHICULAR:</td>
                  <td className="imp-mono" style={{ textTransform: 'uppercase' }}>{orden.niv || 'PENDIENTE'}</td>
                </tr>
                <tr>
                  <td className="imp-et">MODELO:</td>
                  <td>{orden.modelo || 'N/A'}</td>
                </tr>
                <tr>
                  <td className="imp-et">COLOR:</td>
                  <td style={{ textTransform: 'uppercase' }}>{caracteristicas.color || 'N/A'}</td>
                </tr>
                <tr>
                  <td className="imp-et">EJES:</td>
                  <td>{caracteristicas.ejes || 'N/A'}</td>
                </tr>
              </tbody>
            </table>
          );
        })}
      </div>

      <div className="imp-firmas" style={{ marginTop: 96, gap: 64 }}>
        <div className="imp-firma">NOMBRE Y FIRMA DE QUIEN RECIBE</div>
        <div className="imp-firma">ARMADORA LEOLCA S.A DE C.V</div>
      </div>
    </div>
  );
}
