import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/dialog';
import { Plus, RefreshCw, FileSpreadsheet, Trash2, AlertCircle, Calendar } from 'lucide-react';
import { toast } from 'sonner';
import {
  solicitudesProveedorApi,
  SolicitudListaItem,
  ProductoCatalogoItem,
} from '../../utils/solicitudesProveedorApi';
import {
  fechaLimiteVencidaConPendientes,
  sumarDiasFechaIso,
} from '../../utils/solicitudesProveedorUtils';
import { obtenerHoyMexico } from '../../utils/tableroProduccion';
import { BuscadorProductoCatalogo } from './BuscadorProductoCatalogo';

interface PartidaBorrador {
  producto_id: string | null;
  clave_contpaqi?: string | null;
  descripcion: string;
  cantidad: number;
  unidad: string;
  nota: string;
}

function varianteEstado(estado: string): 'default' | 'secondary' | 'destructive' | 'outline' {
  if (estado === 'Cerrada') return 'default';
  if (estado === 'Enviada') return 'secondary';
  if (estado === 'Cancelada') return 'destructive';
  return 'outline';
}

export function SolicitudesProveedorListPage() {
  const navigate = useNavigate();
  const hoyIso = obtenerHoyMexico();

  const [solicitudes, setSolicitudes] = useState<SolicitudListaItem[]>([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  // Modal Nueva Solicitud
  const [modalOpen, setModalOpen] = useState(false);
  const [fechaLimite, setFechaLimite] = useState(() => sumarDiasFechaIso(hoyIso, 3));
  const [notas, setNotas] = useState('');
  const [partidas, setPartidas] = useState<PartidaBorrador[]>([]);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    setErrorCarga(null);
    try {
      const lista = await solicitudesProveedorApi.listar();
      setSolicitudes(lista);
    } catch (err: any) {
      setErrorCarga(err?.message || 'No se pudieron cargar las solicitudes.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const abrirNueva = () => {
    setFechaLimite(sumarDiasFechaIso(hoyIso, 3));
    setNotas('');
    setPartidas([]);
    setModalOpen(true);
  };

  const agregarDesdeCatalogo = (prod: ProductoCatalogoItem) => {
    setPartidas((prev) => [
      ...prev,
      {
        producto_id: prod.id,
        clave_contpaqi: prod.clave_contpaqi || null,
        descripcion: prod.nombre,
        cantidad: 1,
        unidad: prod.unidad || 'pza',
        nota: '',
      },
    ]);
  };

  const agregarTextoLibre = (desc: string) => {
    setPartidas((prev) => [
      ...prev,
      {
        producto_id: null,
        clave_contpaqi: null,
        descripcion: desc,
        cantidad: 1,
        unidad: 'pza',
        nota: '',
      },
    ]);
  };

  const actualizarPartida = (idx: number, campo: keyof PartidaBorrador, valor: any) => {
    setPartidas((prev) => prev.map((p, i) => (i === idx ? { ...p, [campo]: valor } : p)));
  };

  const eliminarPartida = (idx: number) => {
    setPartidas((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleCrear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (partidas.length === 0) {
      toast.error('Agrega al menos una pieza a la solicitud');
      return;
    }
    if (partidas.some((p) => !p.descripcion.trim() || Number(p.cantidad) <= 0)) {
      toast.error('Todas las partidas deben tener descripción y cantidad mayor a cero');
      return;
    }
    setGuardando(true);
    try {
      const creada = await solicitudesProveedorApi.crear({
        fecha: hoyIso,
        fecha_limite: fechaLimite || null,
        notas: notas.trim() || null,
        partidas: partidas.map((p) => ({
          producto_id: p.producto_id,
          descripcion: p.descripcion.trim(),
          cantidad: Number(p.cantidad),
          unidad: p.unidad.trim() || null,
          nota: p.nota.trim() || null,
        })),
      });
      toast.success(`Solicitud ${creada.folio} creada`);
      setModalOpen(false);
      navigate(`/solicitudes-proveedor/${creada.id}`);
    } catch (err: any) {
      toast.error('No se pudo crear la solicitud', { description: err?.message });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-5 p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-primary" />
            Solicitudes a proveedores
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Pide cotización a varios proveedores, compara precios y genera las órdenes de compra.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={cargar} disabled={cargando}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${cargando ? 'animate-spin' : ''}`} />
            Actualizar
          </Button>
          <Button type="button" size="sm" onClick={abrirNueva} data-testid="btn-nueva-solicitud">
            <Plus className="w-4 h-4 mr-1.5" />
            Nueva solicitud
          </Button>
        </div>
      </div>

      {errorCarga && (
        <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex items-center justify-between gap-3 text-sm text-destructive">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorCarga}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={cargar}>
            Reintentar
          </Button>
        </div>
      )}

      <Card className="bg-card border-border/60">
        <CardHeader className="py-3 px-4 border-b border-border/50">
          <CardTitle className="text-xs uppercase tracking-wider text-muted-foreground">
            Solicitudes registradas ({solicitudes.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-muted-foreground">
                  <th className="py-2.5 px-3">Folio</th>
                  <th className="py-2.5 px-3">Fecha</th>
                  <th className="py-2.5 px-3">Fecha límite</th>
                  <th className="py-2.5 px-3 text-center">Partidas</th>
                  <th className="py-2.5 px-3 text-center">Respuestas</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {cargando ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-muted-foreground">
                      Cargando solicitudes...
                    </td>
                  </tr>
                ) : solicitudes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-muted-foreground">
                      Aún no hay solicitudes de cotización. Crea una con &quot;Nueva solicitud&quot;.
                    </td>
                  </tr>
                ) : (
                  solicitudes.map((s) => {
                    const vencida = fechaLimiteVencidaConPendientes(
                      s.fecha_limite,
                      hoyIso,
                      s.invitados_respondidos,
                      s.invitados_total,
                      s.estado,
                    );
                    return (
                      <tr
                        key={s.id}
                        onClick={() => navigate(`/solicitudes-proveedor/${s.id}`)}
                        className="hover:bg-muted/30 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 font-mono font-semibold text-foreground">{s.folio}</td>
                        <td className="py-3 px-3 font-mono text-muted-foreground">{s.fecha}</td>
                        <td className={`py-3 px-3 font-mono ${vencida ? 'text-destructive font-semibold' : 'text-muted-foreground'}`}>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            {s.fecha_limite || '—'}
                            {vencida && <span className="text-[10px] uppercase">(vencida)</span>}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-foreground">{s.num_partidas}</td>
                        <td className="py-3 px-3 text-center text-foreground">
                          {s.invitados_respondidos} de {s.invitados_total} respondieron
                        </td>
                        <td className="py-3 px-3 text-center">
                          <Badge variant={varianteEstado(s.estado)}>{s.estado}</Badge>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal Nueva Solicitud */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-card text-foreground border-border">
          <DialogHeader>
            <DialogTitle>Nueva solicitud de cotización</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Agrega las piezas que necesitas cotizar desde el catálogo (nombre o clave CONTPAQi) o como texto libre.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCrear} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Fecha límite de respuesta</Label>
                <Input
                  type="date"
                  value={fechaLimite}
                  onChange={(e) => setFechaLimite(e.target.value)}
                  className="h-9 text-xs font-mono bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Notas (opcional)</Label>
                <Input
                  type="text"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Indicaciones para compras..."
                  className="h-9 text-xs bg-background"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-border pt-3">
              <Label className="text-xs font-semibold">Agregar piezas</Label>
              <BuscadorProductoCatalogo
                onSeleccionarProducto={agregarDesdeCatalogo}
                onTextoLibre={agregarTextoLibre}
              />
            </div>

            {partidas.length > 0 && (
              <div className="border border-border rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="p-2">Descripción</th>
                      <th className="p-2 w-20 text-center">Cant.</th>
                      <th className="p-2 w-20">Unidad</th>
                      <th className="p-2">Nota</th>
                      <th className="p-2 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {partidas.map((p, idx) => (
                      <tr key={idx}>
                        <td className="p-1.5">
                          <Input
                            type="text"
                            value={p.descripcion}
                            onChange={(e) => actualizarPartida(idx, 'descripcion', e.target.value)}
                            className="h-7 text-xs bg-background"
                          />
                          {!p.producto_id && (
                            <span className="text-[10px] text-amber-600 dark:text-amber-400">
                              Texto libre (sin producto ligado)
                            </span>
                          )}
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="number"
                            step="any"
                            min="0.01"
                            value={p.cantidad}
                            onChange={(e) => actualizarPartida(idx, 'cantidad', e.target.value)}
                            className="h-7 text-xs font-mono text-center bg-background"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="text"
                            value={p.unidad}
                            onChange={(e) => actualizarPartida(idx, 'unidad', e.target.value)}
                            className="h-7 text-xs bg-background"
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="text"
                            value={p.nota}
                            onChange={(e) => actualizarPartida(idx, 'nota', e.target.value)}
                            placeholder="Opcional"
                            className="h-7 text-xs bg-background"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => eliminarPartida(idx)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" size="sm" disabled={guardando}>
                {guardando ? 'Creando...' : 'Crear solicitud'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
