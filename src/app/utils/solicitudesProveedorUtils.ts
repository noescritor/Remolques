/**
 * Utilidades puras para Solicitudes de cotización a proveedores.
 * Sin dependencias de React ni navegador (probables directo en Deno).
 */

export interface PartidaPdfInput {
  orden?: number;
  descripcion: string;
  cantidad: number;
  unidad?: string | null;
  nota?: string | null;
  producto?: {
    clave_contpaqi?: string | null;
    costo?: number | null;
    precio_unitario?: number | null;
  } | null;
  // Campos internos que JAMÁS deben pasar al PDF
  costo?: number;
  precio_venta?: number;
  ultimo_precio?: number;
}

export interface SolicitudPdfInput {
  folio: string;
  fecha: string;
  fecha_limite?: string | null;
  // Campos internos que JAMÁS deben pasar al PDF
  cliente_nombre?: string | null;
  proyecto_nombre?: string | null;
  proyecto_id?: string | null;
  cotizacion_id?: string | null;
  partidas: PartidaPdfInput[];
}

export interface InvitadoPdfInput {
  proveedor?: {
    nombre: string;
    contacto?: string | null;
  } | null;
}

export interface DatosPdfSolicitud {
  folio: string;
  fecha: string;
  fecha_limite: string | null;
  proveedor_nombre: string;
  proveedor_contacto: string | null;
  partidas: Array<{
    numero: number;
    clave: string;
    descripcion: string;
    cantidad: number;
    unidad: string;
    nota: string;
  }>;
}

/**
 * Normaliza un teléfono mexicano a 10 dígitos y antepone 52 (formato wa.me/52XXXXXXXXXX).
 * Acepta +52 (442) 123-4567, 52 442 123 4567, 521 442 123 4567, 4421234567.
 * Rechaza números que no queden en 10 dígitos (p. ej. 7 dígitos).
 */
export function normalizarTelefonoWhatsAppMx(telefono?: string | null): string | null {
  if (!telefono) return null;
  const digitos = String(telefono).replace(/\D/g, '');
  let diez = '';
  if (digitos.length === 10) {
    diez = digitos;
  } else if (digitos.length === 12 && digitos.startsWith('52')) {
    diez = digitos.slice(2);
  } else if (digitos.length === 13 && digitos.startsWith('521')) {
    diez = digitos.slice(3);
  } else {
    return null;
  }
  if (diez.length !== 10 || /^0+$/.test(diez)) return null;
  return `52${diez}`;
}

export function construirMensajeWhatsAppSolicitud(datos: {
  folio: string;
  fecha_limite?: string | null;
  proveedor_nombre?: string | null;
  partidas: Array<{ descripcion: string; cantidad: number; unidad?: string | null }>;
}): string {
  const saludo = datos.proveedor_nombre ? `Hola ${datos.proveedor_nombre},` : 'Hola,';
  const limite = datos.fecha_limite ? `\nFecha límite de respuesta: ${datos.fecha_limite}` : '';
  const lista = (datos.partidas || [])
    .map((p, i) => `${i + 1}. ${p.descripcion} — ${p.cantidad}${p.unidad ? ` ${p.unidad}` : ''}`)
    .join('\n');
  return `${saludo} te compartimos nuestra solicitud de cotización ${datos.folio}.${limite}\n\nPiezas solicitadas:\n${lista}\n\nQuedamos atentos a tu cotización. Gracias.`;
}

export function construirUrlWhatsAppSolicitud(
  telefono: string | null | undefined,
  datos: {
    folio: string;
    fecha_limite?: string | null;
    proveedor_nombre?: string | null;
    partidas: Array<{ descripcion: string; cantidad: number; unidad?: string | null }>;
  },
): string | null {
  const tel = normalizarTelefonoWhatsAppMx(telefono);
  if (!tel) return null;
  const msg = construirMensajeWhatsAppSolicitud(datos);
  return `https://wa.me/${tel}?text=${encodeURIComponent(msg)}`;
}

/**
 * Construye el payload estrictamente sanitizado para el PDF de "Solicitud de cotización".
 * Nunca incluye costos de Leolca, precios de venta, precios de otros proveedores,
 * ni nombres de clientes o proyectos.
 */
export function construirDatosPdfSolicitud(
  solicitud: SolicitudPdfInput,
  invitado?: InvitadoPdfInput | null,
): DatosPdfSolicitud {
  return {
    folio: String(solicitud.folio || ''),
    fecha: String(solicitud.fecha || ''),
    fecha_limite: solicitud.fecha_limite ? String(solicitud.fecha_limite) : null,
    proveedor_nombre: String(invitado?.proveedor?.nombre || 'Proveedor'),
    proveedor_contacto: invitado?.proveedor?.contacto ? String(invitado.proveedor.contacto) : null,
    partidas: (solicitud.partidas || []).map((p, idx) => ({
      numero: idx + 1,
      clave: String(p.producto?.clave_contpaqi || ''),
      descripcion: String(p.descripcion || ''),
      cantidad: Number(p.cantidad) || 0,
      unidad: String(p.unidad || ''),
      nota: String(p.nota || ''),
    })),
  };
}

export function fechaLimiteVencidaConPendientes(
  fechaLimite: string | null | undefined,
  hoyIso: string,
  respondidos: number,
  total: number,
  estado: string,
): boolean {
  if (!fechaLimite) return false;
  if (estado === 'Cerrada' || estado === 'Cancelada') return false;
  if (fechaLimite >= hoyIso) return false;
  return total === 0 || respondidos < total;
}

export function sumarDiasFechaIso(fechaIso: string, dias: number): string {
  const [y, m, d] = fechaIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + dias));
  return dt.toISOString().slice(0, 10);
}
