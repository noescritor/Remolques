/**
 * Banco de muestras de la Parte 2 (impresión HTML) con DATOS FICTICIOS.
 * Se sirve con el dev server local de Vite:  /scripts/dev/impresion_muestras.html?v=<vista>[&largo=1]
 * y se imprime a PDF con Chrome headless (ver scripts/dev/impresion_muestras.mjs).
 */
import { createRoot } from 'react-dom/client';
import '../../src/styles/index.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/dm-mono/400.css';
import '@fontsource/dm-mono/500.css';
import { CalidadImpresion } from '../../src/app/components/Calidad/CalidadImpresion';
import { LiberacionPDF } from '../../src/app/components/OrdenesTrabajo/LiberacionPDF';
import { OrdenTrabajoPDF } from '../../src/app/components/OrdenesTrabajo/OrdenTrabajoPDF';
import { construirValeEntregaHtml } from '../../src/app/components/OrdenesTrabajo/valeEntregaHtml';
import { ImpresionPlanSemanal } from '../../src/app/components/PlanProduccion/ImpresionPlanSemanal';
import { CompraPDFTemplate } from '../../src/app/components/ComprasProveedor/CompraPDFTemplate';
import { cssImpresionCompleto, logoLeolcaHtml } from '../../src/app/components/pdf/impresionTema';

const params = new URLSearchParams(location.search);
const vista = params.get('v') || 'calidad';
const largo = params.get('largo') === '1';

const ajustes = { nombre_empresa: 'ARMADORA LEOLCA (demo)', direccion: 'Domicilio ficticio 123, Puebla', telefono: '55 0000 0000', email: 'demo@ejemplo.test' };

const orden: any = {
  id: 'ot1', organizacion_id: 'o', nomenclatura_id: 'OT-DEMO-001', niv: 'NIVFICTICIO000001', modelo: 'Plataforma 48 ft demo',
  tipo_equipo: 'plataforma', estado: 'En producción', created_at: '2026-12-01', origen: 'cotizacion',
  cliente: { id: 'c1', nombre_razon_social: 'Transportes Ficticios del Norte SA de CV', nombre_comercial: 'Transportes Ficticios' },
  caracteristicas: {
    descripcion_corta: 'Plataforma demo', color: 'Azul demo', ejes: '3',
    ficha: {
      cabecera: {
        cliente: 'Transportes Ficticios del Norte', numero_pedido: 'PED-9001', telefono: '55 1111 1111', correo: 'cliente@ejemplo.test',
        nombre_proyecto: 'Proyecto demo', fecha_pedido: '2026-12-01', pedido_recibido_por: 'Ana Demo', fecha_inicio_prevista: '2026-12-10',
        trabajo_autorizado_por: 'Luis Demo', fecha_fin_prevista: '2027-01-15', compilada_por: 'Operador Demo',
      },
      cantidad_texto: '1 PLATAFORMA 48 FT DEMO',
      caracteristicas: Array.from({ length: 14 }, (_, i) => ({ etiqueta: `Característica ${i + 1}`, valor: `Valor ficticio ${i + 1}` })),
      accesorios_extra: Array.from({ length: 4 }, (_, i) => ({ etiqueta: `Accesorio ${i + 1}`, valor: i % 2 ? 'No' : 'Sí, demo' })),
      nota: 'Nota ficticia de la orden de trabajo.',
    },
  },
};

function plantilla(n: number): any {
  return {
    id: 'pl1', organizacion_id: 'o', linea_producto_id: 'l1', formato: params.get('f') === 'entrega' ? 'entrega' : 'control_total', nombre: 'Demo', version: 1, estado: 'activa',
    revision_formato: 'REV-01', fecha_revision_formato: '2026-11-01',
    config: { unidades: ['Única'], etiquetas_resultado: { conforme: 'C', no_conforme: 'NC' }, bloquea_liberacion: false },
    origen: 'editor',
    grupos: Array.from({ length: n }, (_, g) => ({
      id: `g${g}`, orden: g + 1, nombre: `Grupo demo ${g + 1}`, numero_original: String(g + 1),
      items: Array.from({ length: 6 }, (_, i) => ({ id: `g${g}i${i}`, orden: i + 1, numero: g * 6 + i + 1, texto: `Actividad ficticia ${g * 6 + i + 1} de revisión`, aplica_si: i === 2 ? 'si aplica' : null })),
    })),
  };
}

const nGrupos = largo ? 9 : 2;
const resultados = plantilla(nGrupos).grupos.flatMap((g: any) =>
  g.items.map((it: any, i: number) => ({ item_id: it.id, unidad: 1, resultado: i % 4 === 0 ? 'no_conforme' : 'conforme', colaborador: 'Operario Demo', fecha_inspeccion: '2026-12-03', observaciones: i % 4 === 0 ? 'Observación ficticia' : null })),
);

const plan = () => {
  const dias = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
  const frentes = [{ id: 'f1', nombre: 'Corte' }, { id: 'f2', nombre: 'Armado' }, { id: 'f3', nombre: 'Pintura' }];
  const tareas: any[] = [];
  dias.forEach((d, di) => frentes.forEach((f, fi) => {
    if ((di + fi) % 3 === 2) return;
    tareas.push({ id: `${d}${f.id}`, fecha: d, frente_id: f.id, estado: 'pendiente', operarios: [{ id: `op${fi}`, nombre: `Operario Demo ${fi + 1}` }], materiales: [{ cantidad: 2, unidad: 'pza', descripcion: 'Viga demo' }], observaciones: 'Obs ficticia', movilidad: di === 1 ? 'Grúa' : null, orden_trabajo: { id: 'ot1', nomenclatura_id: 'OT-DEMO-001' } });
  }));
  return <ImpresionPlanSemanal areaNombre="Producción demo" esReparaciones={false} lunes="2026-12-07" mostrarSabado={false} frentes={frentes} tareas={tareas} />;
};

const compra: any = {
  id: 'cp1', organizacion_id: 'o', folio: 'OC-DEMO-01', estado: 'Pendiente', fecha: '2026-12-02', total: 0,
  items: Array.from({ length: largo ? 40 : 4 }, (_, i) => ({ id: `ci${i}`, material_id: `m${i}`, cantidad: 2 + i, costo_unitario: 120.5 + i })),
};
compra.total = compra.items.reduce((s: number, i: any) => s + i.cantidad * i.costo_unitario, 0);
const productosLookup: any = Object.fromEntries(compra.items.map((i: any, n: number) => [i.material_id, { id: i.material_id, nombre: `Material ficticio ${n + 1}` }]));

const lineasVale = Array.from({ length: largo ? 60 : 6 }, (_, i) => ({
  linea_id: `l${i}`, fase_clave: i % 2 ? 'armado' : 'corte', fase_nombre: i % 2 ? 'Armado' : 'Corte', descripcion: `Material ficticio ${i + 1} con descripción larga de ejemplo`,
  cantidad_requerida: 5 + i, unidad: 'pz', cantidad_entregada: i % 3, cantidad_pendiente: 5 + i - (i % 3), estado_entrega: i % 3 ? 'parcial' : 'pendiente',
  ultima_entrega: i % 3 ? { operario_nombre: 'Operario Demo', fecha: '2026-12-04' } : null,
}));

function Vale() {
  const { cuerpoHtml } = construirValeEntregaHtml({
    orden, datos: { lineas: lineasVale, entregas: [] }, modelo: 'PLATAFORMA 48 FT DEMO',
    metricas: { porcentaje_avance: 33, total_piezas_entregadas: 40, total_piezas_requeridas: 120 }, ahora: new Date('2026-12-08T10:00:00'),
  });
  return (
    <>
      <style>{cssImpresionCompleto()}</style>
      <div dangerouslySetInnerHTML={{ __html: cuerpoHtml }} />
    </>
  );
}

function Nota() {
  // Ticket: la imagen es un canvas; aquí un dibujo ficticio de 80 mm
  const c = document.createElement('canvas');
  c.width = 300; c.height = 420;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 300, 420); x.fillStyle = '#111'; x.font = '16px sans-serif';
  x.fillText('TICKET DEMO #123', 20, 40); x.fillText('1x Servicio ficticio  $500.00', 20, 90); x.fillText('Total $500.00', 20, 140);
  const html = `<style>${cssImpresionCompleto('@page { size: auto; margin: 0; } .imp-ticket { width: 80mm; max-width: 100%; margin: 0 auto; padding: 4mm 0 0; } .imp-ticket .imp-logo { margin: 0 auto 3mm; display:block } .imp-ticket img { display: block; width: 80mm; max-width: 100%; height: auto; }')}</style>
    <div class="imp-hoja imp-ticket">${logoLeolcaHtml(14)}<img src="${c.toDataURL()}" /></div>`;
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

const vistas: Record<string, JSX.Element> = {
  calidad: <CalidadImpresion plantilla={plantilla(nGrupos)} inspeccion={{ folio: 'INS-DEMO-01', evaluado_por: 'Inspector Demo', fecha_inicio: '2026-12-03', fecha_liberacion: '2026-12-05', liberado_por: 'Jefe Demo' }} orden={{ etiqueta: 'Demo', cliente_nombre: 'Cliente Ficticio SA', modelo: 'Plataforma demo', niv: 'NIVFICTICIO000001' }} resultados={resultados} ajustes={ajustes} onCerrar={() => {}} />,
  calidad_blanco: <CalidadImpresion plantilla={plantilla(nGrupos)} enBlanco ajustes={ajustes} onCerrar={() => {}} />,
  orden: <OrdenTrabajoPDF orden={orden} ajustes={ajustes} />,
  liberacion: <LiberacionPDF ordenes={[orden, { ...orden, id: 'ot2', niv: 'NIVFICTICIO000002' }]} />,
  vale: <Vale />,
  plan: plan(),
  compra: <CompraPDFTemplate compra={compra} proveedor={{ id: 'p1', nombre: 'Proveedor Ficticio SA', telefono: '55 2222 2222', dias_credito: 30 } as any} productosLookup={productosLookup} />,
  nota: <Nota />,
};

createRoot(document.getElementById('root')!).render(<div id="muestra">{vistas[vista]}</div>);
