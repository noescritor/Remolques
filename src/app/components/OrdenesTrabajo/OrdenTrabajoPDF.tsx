import React, { useState } from 'react';
import { OrdenTrabajo } from '../../types';
import { Button } from '../ui/button';
import { RefreshCw, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { EstilosImpresion, LogoLeolcaImpresion } from '../pdf/impresionTema';

interface OrdenTrabajoPDFProps {
  orden: OrdenTrabajo;
  ajustes?: any;
  onRegenerarFicha?: (id: string) => Promise<void>;
}

export function OrdenTrabajoPDF({ orden, ajustes, onRegenerarFicha }: OrdenTrabajoPDFProps) {
  const [regenerando, setRegenerando] = useState(false);
  const ficha = orden.caracteristicas?.ficha;

  const handleRegenerar = async () => {
    if (!onRegenerarFicha) return;
    setRegenerando(true);
    try {
      await onRegenerarFicha(orden.id);
      toast.success('Ficha técnica regenerada con éxito');
    } catch (e: any) {
      toast.error('Error al regenerar ficha: ' + (e.message || 'Error desconocido'));
    } finally {
      setRegenerando(false);
    }
  };

  if (!ficha) {
    return (
      <div className="bg-white text-black p-8 rounded-lg shadow border border-slate-300 font-sans max-w-4xl mx-auto my-4">
        <div className="flex items-start gap-4 p-4 bg-amber-50 border border-amber-200 rounded-lg mb-6">
          <AlertCircle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h3 className="font-bold text-amber-900 text-sm">
              {orden.origen === 'manual'
                ? 'Orden de trabajo manual sin ficha técnica'
                : 'Esta orden se generó antes del formato nuevo'}
            </h3>
            <p className="text-xs text-amber-700 mt-1">
              {orden.origen === 'manual'
                ? 'Esta unidad fue registrada directamente en planta sin cotización asociada.'
                : 'Para visualizar la Orden de Trabajo en el formato oficial de una página, es necesario reconstruir la ficha técnica a partir de los datos actuales de la cotización.'}
            </p>
            {onRegenerarFicha && orden.origen !== 'manual' && orden.cotizacion_id && (
              <Button
                onClick={handleRegenerar}
                disabled={regenerando}
                size="sm"
                className="mt-3 bg-amber-600 hover:bg-amber-700 text-white"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-2 ${regenerando ? 'animate-spin' : ''}`} />
                {regenerando ? 'Regenerando ficha...' : 'Regenerar ficha'}
              </Button>
            )}
          </div>
        </div>

        {/* Resumen básico de compatibilidad para órdenes legacy */}
        <div className="text-xs space-y-2 text-slate-600">
          <p><strong>Nomenclatura:</strong> {orden.nomenclatura_id}</p>
          <p><strong>NIV:</strong> {orden.niv || 'Pendiente'}</p>
          <p><strong>Modelo:</strong> {orden.modelo || 'Sin modelo'}</p>
          <p><strong>Descripción:</strong> {orden.caracteristicas?.descripcion_corta || 'Remolque'}</p>
        </div>
      </div>
    );
  }

  const { cabecera, cantidad_texto, caracteristicas, accesorios_extra, nota } = ficha;
  const nombreEmpresa = ajustes?.nombre_empresa || 'Armadora LEOLCA S.A de C.V.';

  return (
    <div className="imp-hoja" style={{ maxWidth: 800, margin: '0 auto', padding: 24 }}>
      <EstilosImpresion pagina="size: A4 portrait; margin: 10mm;" />
      <style>{`
        @media print {
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {/* ENCABEZADO */}
      <div className="imp-encabezado">
        <div className="imp-encabezado-izq">
          <LogoLeolcaImpresion />
          <h1 className="imp-titulo">Orden de trabajo para remolque</h1>
          <p className="imp-fuerte" style={{ marginTop: 6, fontSize: 10.5 }}>{nombreEmpresa}</p>
          <p className="imp-sec" style={{ fontSize: 9.5 }}>
            {ajustes?.direccion || 'Camino a San Antonio Buenavista, Localidad San Miguel Ayotla'}
          </p>
          <p className="imp-sec" style={{ fontSize: 9.5 }}>
            {ajustes?.ciudad ? `${ajustes.ciudad}, ` : ''}
            {ajustes?.estado ? `${ajustes.estado}, ` : 'Ahuazotepec, Puebla, '}
            {ajustes?.codigo_postal || '73180'}
          </p>
          <p className="imp-sec" style={{ fontSize: 9.5 }}>
            Tel: {ajustes?.telefono || '55-36-52-62-80'} · {ajustes?.email || 'leolcaarmadora100@gmail.com'}
          </p>
        </div>
        <div className="imp-encabezado-der">
          <div className="imp-meta-fila">
            <span className="imp-etiqueta">ID</span>
            <span className="imp-meta-valor">{orden.nomenclatura_id}</span>
          </div>
          {orden.niv && (
            <div className="imp-meta-fila">
              <span className="imp-etiqueta">NIV</span>
              <span className="imp-meta-valor">{orden.niv}</span>
            </div>
          )}
        </div>
      </div>

      {/* METADATOS GRID */}
      <table className="imp-tabla imp-rejilla" style={{ marginBottom: 12 }}>
        <tbody>
          <tr>
            <td className="imp-et" style={{ width: '18%' }}>NOMBRE DE CLIENTE</td>
            <td className="imp-fuerte" style={{ width: '48%', textTransform: 'uppercase' }}>{cabecera.cliente || '\u00A0'}</td>
            <td className="imp-et" style={{ width: '18%' }}>NÚMERO DE PEDIDO</td>
            <td className="imp-mono" style={{ width: '16%' }}>{cabecera.numero_pedido || '\u00A0'}</td>
          </tr>
          <tr>
            <td className="imp-et">TELÉFONO DEL CLIENTE</td>
            <td>{cabecera.telefono || '\u00A0'}</td>
            <td className="imp-et">CORREO ELECTRÓNICO</td>
            <td>{cabecera.correo || '\u00A0'}</td>
          </tr>
          <tr>
            <td className="imp-et">NOMBRE DEL PROYECTO</td>
            <td className="imp-fuerte">{cabecera.nombre_proyecto || '\u00A0'}</td>
            <td className="imp-et">FECHA DEL PEDIDO</td>
            <td className="imp-mono">{cabecera.fecha_pedido || '\u00A0'}</td>
          </tr>
          <tr>
            <td className="imp-et">PEDIDO RECIBIDO POR</td>
            <td>{cabecera.pedido_recibido_por || '\u00A0'}</td>
            <td className="imp-et">FECHA INICIO PREVISTA</td>
            <td className="imp-mono">{cabecera.fecha_inicio_prevista || '\u00A0'}</td>
          </tr>
          <tr>
            <td className="imp-et">TRABAJO AUTORIZADO POR</td>
            <td>{cabecera.trabajo_autorizado_por || '\u00A0'}</td>
            <td className="imp-et">FINALIZACIÓN PREVISTA</td>
            <td className="imp-mono">{cabecera.fecha_fin_prevista || '\u00A0'}</td>
          </tr>
        </tbody>
      </table>

      {/* BLOQUE DESCRIPCIÓN DEL TRABAJO */}
      <div className="imp-seccion" style={{ marginTop: 0 }}>
        <span>Descripción del trabajo</span>
      </div>
      <table className="imp-tabla imp-rejilla" style={{ marginBottom: 10 }}>
        <tbody>
          <tr>
            <td className="imp-et" style={{ width: '28%' }}>CANTIDAD</td>
            <td className="imp-fuerte" style={{ width: '72%', textTransform: 'uppercase' }}>{cantidad_texto}</td>
          </tr>
        </tbody>
      </table>

      <div className="imp-banda">Características</div>
      <table className="imp-tabla imp-rejilla" style={{ marginBottom: 10 }}>
        <tbody>
          {caracteristicas.map((car) => (
            <tr key={car.etiqueta}>
              <td className="imp-et" style={{ width: '35%' }}>{car.etiqueta}</td>
              <td style={{ width: '65%' }}>{car.valor}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="imp-banda">Accesorios extra</div>
      <table className="imp-tabla imp-rejilla" style={{ marginBottom: 10 }}>
        <tbody>
          {accesorios_extra.map((acc) => (
            <tr key={acc.etiqueta}>
              <td className="imp-et" style={{ width: '35%' }}>{acc.etiqueta}</td>
              <td style={{ width: '65%' }}>{acc.valor}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Nota */}
      <div className="imp-nota" style={{ minHeight: 36 }}>
        <span className="imp-etiqueta">Nota: </span>
        <span>{nota || 'Ninguna observación adicional.'}</span>
      </div>

      {/* PIE DE FIRMAS */}
      <div className="imp-firmas">
        <div>
          <div className="imp-firma">ORDEN DE TRABAJO COMPILADA POR</div>
          {cabecera.compilada_por && (
            <p className="imp-sec imp-centro" style={{ marginTop: 3 }}>{cabecera.compilada_por}</p>
          )}
        </div>
        <div>
          <div className="imp-firma">APROBACIÓN DEL CLIENTE</div>
        </div>
      </div>
    </div>
  );
}
