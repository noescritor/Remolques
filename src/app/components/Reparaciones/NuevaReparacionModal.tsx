import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Plus, Trash2, UserPlus, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Textarea } from '../ui/textarea';
import { ClienteModal } from '../Clientes/ClienteModal';
import { hoyMexicoIso } from '../../utils/cobros';
import { traducirErrorReparaciones } from '../../utils/reparacionesCalc';
import {
  reparacionesApi,
  type ClienteBasicoDto,
  type EquipoClienteDto,
  type ReparacionListaItemDto,
  type ReparacionTipoDto,
} from './reparacionesApi';

const TIPOS_UNIDAD_SUGERIDOS = [
  'Remolque',
  'Dolly',
  'Termo',
  'Góndola',
  'Trailita',
  'Jaula',
  'Pipa',
  'Caja seca',
  'Full',
  'Portacontenedor',
  'Camioneta',
];

interface EquipoFormItem {
  key: string;
  modo: 'existente' | 'nuevo';
  equipo_cliente_id: string;
  nuevo_equipo: {
    tipo: string;
    placas: string;
    niv: string;
    marca: string;
    modelo: string;
    color: string;
  };
  trabajos: Array<{ key: string; tipo_id: string; trabajo: string }>;
  avisoDuplicado: string | null;
}

function nuevoBloqueEquipo(): EquipoFormItem {
  const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    key: uid,
    modo: 'nuevo',
    equipo_cliente_id: '',
    nuevo_equipo: { tipo: 'Remolque', placas: '', niv: '', marca: '', modelo: '', color: '' },
    trabajos: [{ key: `${uid}-t1`, tipo_id: '', trabajo: '' }],
    avisoDuplicado: null,
  };
}

interface NuevaReparacionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientes: ClienteBasicoDto[];
  tipos: ReparacionTipoDto[];
  onClienteCreado: (cli: ClienteBasicoDto) => void;
  onTipoCreado: (tipo: ReparacionTipoDto) => void;
  onCreada: (reparacionId: string) => Promise<void>;
}

export function NuevaReparacionModal({
  open,
  onOpenChange,
  clientes,
  tipos,
  onClienteCreado,
  onTipoCreado,
  onCreada,
}: NuevaReparacionModalProps) {
  const [busquedaCliente, setBusquedaCliente] = useState('');
  const [clienteId, setClienteId] = useState('');
  const [fechaEntrada, setFechaEntrada] = useState(hoyMexicoIso());
  const [contacto, setContacto] = useState('');
  const [telefono, setTelefono] = useState('');
  const [observacion, setObservacion] = useState('');
  const [esGarantia, setEsGarantia] = useState(false);
  const [reparacionOrigenId, setReparacionOrigenId] = useState('');
  const [sinCobro, setSinCobro] = useState(false);
  const [motivoSinCobro, setMotivoSinCobro] = useState('');
  const [equipos, setEquipos] = useState<EquipoFormItem[]>([nuevoBloqueEquipo()]);

  const [unidadesCliente, setUnidadesCliente] = useState<EquipoClienteDto[]>([]);
  const [repsCliente, setRepsCliente] = useState<ReparacionListaItemDto[]>([]);
  const [nuevoClienteOpen, setNuevoClienteOpen] = useState(false);
  const [nuevoTipoNombre, setNuevoTipoNombre] = useState('');
  const [creandoTipo, setCreandoTipo] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);

  const clientesFiltrados = useMemo(() => {
    const q = busquedaCliente.trim().toLowerCase();
    if (!q) return clientes.slice(0, 60);
    return clientes.filter((c) => c.nombre_razon_social.toLowerCase().includes(q)).slice(0, 60);
  }, [clientes, busquedaCliente]);

  // Cargar unidades y reparaciones previas del cliente seleccionado
  useEffect(() => {
    if (!open || !clienteId) {
      setUnidadesCliente([]);
      setRepsCliente([]);
      return;
    }
    let activo = true;
    Promise.allSettled([
      reparacionesApi.listarEquiposCliente({ cliente_id: clienteId }),
      reparacionesApi.listarReparaciones({ cliente_id: clienteId }),
    ]).then(([eqRes, repRes]) => {
      if (!activo) return;
      if (eqRes.status === 'fulfilled') setUnidadesCliente(eqRes.value);
      if (repRes.status === 'fulfilled') setRepsCliente(repRes.value);
    });
    const cli = clientes.find((c) => c.id === clienteId);
    if (cli) {
      if (!contacto && cli.nombre_contacto) setContacto(cli.nombre_contacto);
      if (!telefono && cli.telefono) setTelefono(cli.telefono);
    }
    return () => {
      activo = false;
    };
  }, [open, clienteId]);

  const verificarUnidadOtroCliente = async (idx: number, valor: string) => {
    const v = valor.trim();
    if (!v || v.toUpperCase() === 'S/N' || v.toUpperCase() === 'S/P' || v.length < 3) {
      setEquipos((prev) => prev.map((e, i) => (i === idx ? { ...e, avisoDuplicado: null } : e)));
      return;
    }
    try {
      const encontrados = await reparacionesApi.listarEquiposCliente({ q: v });
      const ajeno = encontrados.find(
        (u) =>
          u.cliente_id !== clienteId &&
          ((u.niv && u.niv.trim().toUpperCase() === v.toUpperCase()) ||
            (u.placas && u.placas.trim().toUpperCase() === v.toUpperCase())),
      );
      setEquipos((prev) =>
        prev.map((e, i) =>
          i === idx
            ? {
                ...e,
                avisoDuplicado: ajeno
                  ? `Aviso: "${v}" ya está registrado en una unidad (${ajeno.tipo}) de otro cliente.`
                  : null,
              }
            : e,
        ),
      );
    } catch {
      // No bloquea la captura si falla la verificación auxiliar
    }
  };

  const handleAgregarTipoRapido = async () => {
    const nom = nuevoTipoNombre.trim();
    if (!nom || creandoTipo) return;
    setCreandoTipo(true);
    try {
      const creado = await reparacionesApi.crearTipo({ nombre: nom });
      onTipoCreado(creado);
      setNuevoTipoNombre('');
      toast.success(`Tipo "${creado.nombre}" agregado al catálogo`);
    } catch (err) {
      toast.error(traducirErrorReparaciones(err));
    } finally {
      setCreandoTipo(false);
    }
  };

  const handleGuardar = async () => {
    if (guardandoRef.current) return;
    setErrorMsg(null);

    if (!clienteId) {
      setErrorMsg('Debes seleccionar un cliente.');
      return;
    }
    if (!fechaEntrada) {
      setErrorMsg('La fecha de entrada es obligatoria.');
      return;
    }
    if (sinCobro && !motivoSinCobro.trim()) {
      setErrorMsg('Debes indicar el motivo cuando marcas "No se cobra".');
      return;
    }
    if (equipos.length === 0) {
      setErrorMsg('Agrega al menos un equipo a reparar.');
      return;
    }
    for (let i = 0; i < equipos.length; i++) {
      const eq = equipos[i];
      if (eq.modo === 'existente' && !eq.equipo_cliente_id) {
        setErrorMsg(`Selecciona una unidad existente en el equipo #${i + 1}.`);
        return;
      }
      if (eq.modo === 'nuevo' && !eq.nuevo_equipo.tipo.trim()) {
        setErrorMsg(`Indica el tipo de unidad en el equipo #${i + 1}.`);
        return;
      }
      if (eq.trabajos.length === 0 || eq.trabajos.some((t) => !t.trabajo.trim())) {
        setErrorMsg(`Captura al menos un trabajo con descripción en el equipo #${i + 1}.`);
        return;
      }
    }

    guardandoRef.current = true;
    setGuardando(true);
    try {
      const res = await reparacionesApi.crearReparacion({
        cliente_id: clienteId,
        fecha_entrada: fechaEntrada,
        es_garantia: esGarantia,
        sin_cobro: sinCobro,
        motivo_sin_cobro: sinCobro ? motivoSinCobro.trim() : null,
        reparacion_origen_id: esGarantia && reparacionOrigenId ? reparacionOrigenId : null,
        observacion: observacion.trim() || null,
        contacto: contacto.trim() || null,
        telefono: telefono.trim() || null,
        equipos: equipos.map((eq) => ({
          equipo_cliente_id: eq.modo === 'existente' ? eq.equipo_cliente_id : null,
          nuevo_equipo:
            eq.modo === 'nuevo'
              ? {
                  tipo: eq.nuevo_equipo.tipo.trim(),
                  placas: eq.nuevo_equipo.placas.trim() || null,
                  niv: eq.nuevo_equipo.niv.trim() || null,
                  marca: eq.nuevo_equipo.marca.trim() || null,
                  modelo: eq.nuevo_equipo.modelo.trim() || null,
                  color: eq.nuevo_equipo.color.trim() || null,
                }
              : null,
          trabajos: eq.trabajos.map((t) => ({
            tipo_id: t.tipo_id || null,
            trabajo: t.trabajo.trim(),
          })),
        })),
      });

      toast.success(`Reparación ${res.reparacion.folio} creada`);
      // Limpiar solo en éxito
      setClienteId('');
      setBusquedaCliente('');
      setFechaEntrada(hoyMexicoIso());
      setContacto('');
      setTelefono('');
      setObservacion('');
      setEsGarantia(false);
      setReparacionOrigenId('');
      setSinCobro(false);
      setMotivoSinCobro('');
      setEquipos([nuevoBloqueEquipo()]);
      onOpenChange(false);
      await onCreada(res.reparacion.id);
    } catch (err) {
      // Cero pérdida silenciosa: conserva todo lo capturado y mantiene abierto el modal
      setErrorMsg(traducirErrorReparaciones(err));
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !guardando && onOpenChange(v)}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 bg-card border-border">
          <DialogHeader className="px-6 py-4 border-b border-border shrink-0">
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <Wrench className="w-5 h-5 text-primary" />
              Nueva orden de reparación
            </DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
            {errorMsg && (
              <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Cliente + Fecha */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-foreground">Cliente *</Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setNuevoClienteOpen(true)}
                  >
                    <UserPlus className="w-3.5 h-3.5 mr-1.5" />
                    Nuevo cliente
                  </Button>
                </div>
                <Input
                  value={busquedaCliente}
                  onChange={(e) => setBusquedaCliente(e.target.value)}
                  placeholder="Filtrar cliente por nombre..."
                />
                <Select value={clienteId} onValueChange={setClienteId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecciona un cliente" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientesFiltrados.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.nombre_razon_social}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label className="text-foreground">Fecha de entrada *</Label>
                <Input
                  type="date"
                  value={fechaEntrada}
                  onChange={(e) => setFechaEntrada(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-foreground">Contacto</Label>
                <Input value={contacto} onChange={(e) => setContacto(e.target.value)} placeholder="Nombre del contacto" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-foreground">Teléfono</Label>
                <Input value={telefono} onChange={(e) => setTelefono(e.target.value)} placeholder="Teléfono" />
              </div>
            </div>

            {/* Garantía y No se cobra */}
            <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-3">
              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={esGarantia}
                    onChange={(e) => setEsGarantia(e.target.checked)}
                    className="rounded border-border"
                  />
                  Es garantía
                </label>
                <label className="flex items-center gap-2 text-sm text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sinCobro}
                    onChange={(e) => setSinCobro(e.target.checked)}
                    className="rounded border-border"
                  />
                  No se cobra
                </label>
              </div>

              {esGarantia && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-muted-foreground">Reparación original (opcional, del mismo cliente)</Label>
                  <Select
                    value={reparacionOrigenId || '__ninguna__'}
                    onValueChange={(v) => setReparacionOrigenId(v === '__ninguna__' ? '' : v)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Seleccionar reparación previa..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__ninguna__">Sin vincular</SelectItem>
                      {repsCliente.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {r.folio} · {r.fecha_entrada}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {sinCobro && (
                <div className="space-y-1.5">
                  <Label className="text-xs text-foreground">Motivo por el que no se cobra *</Label>
                  <Input
                    value={motivoSinCobro}
                    onChange={(e) => setMotivoSinCobro(e.target.value)}
                    placeholder="Ej. Garantía de alineación anterior, cortesía..."
                  />
                </div>
              )}
            </div>

            {/* Equipos y trabajos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-base font-semibold text-foreground">
                  Equipos a reparar ({equipos.length})
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEquipos((prev) => [...prev, nuevoBloqueEquipo()])}
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Agregar equipo
                </Button>
              </div>

              {equipos.map((eq, idx) => (
                <div key={eq.key} className="rounded-lg border border-border bg-background p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">Equipo #{idx + 1}</span>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={eq.modo === 'existente' ? 'default' : 'outline'}
                        disabled={unidadesCliente.length === 0}
                        onClick={() =>
                          setEquipos((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, modo: 'existente' } : item)),
                          )
                        }
                      >
                        Unidad existente ({unidadesCliente.length})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={eq.modo === 'nuevo' ? 'default' : 'outline'}
                        onClick={() =>
                          setEquipos((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, modo: 'nuevo' } : item)),
                          )
                        }
                      >
                        Nueva unidad
                      </Button>
                      {equipos.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEquipos((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="w-4 h-4 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {eq.modo === 'existente' ? (
                    <Select
                      value={eq.equipo_cliente_id}
                      onValueChange={(v) =>
                        setEquipos((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, equipo_cliente_id: v } : item)),
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecciona una unidad del cliente..." />
                      </SelectTrigger>
                      <SelectContent>
                        {unidadesCliente.map((u) => (
                          <SelectItem key={u.id} value={u.id}>
                            {u.tipo}
                            {u.placas ? ` · Placas: ${u.placas}` : ''}
                            {u.niv ? ` · NIV: ${u.niv}` : ''}
                            {u.color ? ` · ${u.color}` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <Label className="text-xs text-muted-foreground">Tipo de unidad *</Label>
                        <Input
                          list="tipos-unidad-sugeridos"
                          value={eq.nuevo_equipo.tipo}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, tipo: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Remolque, Dolly, Termo..."
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Placas</Label>
                        <Input
                          value={eq.nuevo_equipo.placas}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, placas: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          onBlur={(e) => verificarUnidadOtroCliente(idx, e.target.value)}
                          placeholder="Opcional"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">NIV / Serie</Label>
                        <Input
                          value={eq.nuevo_equipo.niv}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, niv: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          onBlur={(e) => verificarUnidadOtroCliente(idx, e.target.value)}
                          placeholder="Opcional"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Marca</Label>
                        <Input
                          value={eq.nuevo_equipo.marca}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, marca: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Opcional"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Modelo</Label>
                        <Input
                          value={eq.nuevo_equipo.modelo}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, modelo: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Opcional"
                        />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground">Color</Label>
                        <Input
                          value={eq.nuevo_equipo.color}
                          onChange={(e) =>
                            setEquipos((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, nuevo_equipo: { ...item.nuevo_equipo, color: e.target.value } }
                                  : item,
                              ),
                            )
                          }
                          placeholder="Opcional"
                        />
                      </div>
                    </div>
                  )}

                  {eq.avisoDuplicado && (
                    <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-foreground flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{eq.avisoDuplicado}</span>
                    </div>
                  )}

                  {/* Trabajos del equipo */}
                  <div className="space-y-2 pt-2 border-t border-border/60">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-medium text-muted-foreground">
                        Trabajos a realizar ({eq.trabajos.length})
                      </Label>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setEquipos((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    trabajos: [
                                      ...item.trabajos,
                                      { key: `${item.key}-${Date.now()}`, tipo_id: '', trabajo: '' },
                                    ],
                                  }
                                : item,
                            ),
                          )
                        }
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Agregar trabajo
                      </Button>
                    </div>

                    {eq.trabajos.map((tr, tIdx) => (
                      <div key={tr.key} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-5">
                          <Select
                            value={tr.tipo_id || '__libre__'}
                            onValueChange={(v) => {
                              const tipoSel = tipos.find((tp) => tp.id === v);
                              setEquipos((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        trabajos: item.trabajos.map((x, j) =>
                                          j === tIdx
                                            ? {
                                                ...x,
                                                tipo_id: v === '__libre__' ? '' : v,
                                                trabajo: tipoSel ? tipoSel.nombre : x.trabajo,
                                              }
                                            : x,
                                        ),
                                      }
                                    : item,
                                ),
                              );
                            }}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Catálogo (opcional)" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__libre__">Trabajo libre</SelectItem>
                              {tipos.map((tp) => (
                                <SelectItem key={tp.id} value={tp.id}>
                                  {tp.nombre}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="sm:col-span-6">
                          <Input
                            value={tr.trabajo}
                            onChange={(e) =>
                              setEquipos((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        trabajos: item.trabajos.map((x, j) =>
                                          j === tIdx ? { ...x, trabajo: e.target.value } : x,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                            placeholder="Descripción del trabajo *"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          {eq.trabajos.length > 1 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setEquipos((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? { ...item, trabajos: item.trabajos.filter((_, j) => j !== tIdx) }
                                      : item,
                                  ),
                                )
                              }
                            >
                              <Trash2 className="w-3.5 h-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              {/* Alta rápida de tipo de reparación */}
              <div className="flex items-center gap-2">
                <Input
                  value={nuevoTipoNombre}
                  onChange={(e) => setNuevoTipoNombre(e.target.value)}
                  placeholder="Agregar nuevo tipo al catálogo (ej. Revisar ABS)..."
                  className="max-w-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!nuevoTipoNombre.trim() || creandoTipo}
                  onClick={handleAgregarTipoRapido}
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  Alta rápida
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-foreground">Observación general</Label>
              <Textarea
                value={observacion}
                onChange={(e) => setObservacion(e.target.value)}
                rows={2}
                placeholder="Notas de ingreso, daños previos, urgencia..."
              />
            </div>

            <datalist id="tipos-unidad-sugeridos">
              {TIPOS_UNIDAD_SUGERIDOS.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>

          <DialogFooter className="px-6 py-3.5 border-t border-border shrink-0">
            <Button type="button" variant="outline" disabled={guardando} onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" disabled={guardando} onClick={handleGuardar}>
              {guardando ? 'Guardando...' : 'Guardar reparación'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ClienteModal
        open={nuevoClienteOpen}
        onOpenChange={setNuevoClienteOpen}
        onGuardar={async (data) => {
          try {
            const creado = await reparacionesApi.crearCliente(data as unknown as Record<string, unknown>);
            onClienteCreado(creado);
            setClienteId(creado.id);
            setNuevoClienteOpen(false);
            toast.success(`Cliente "${creado.nombre_razon_social}" creado`);
          } catch (err) {
            toast.error(traducirErrorReparaciones(err));
          }
        }}
      />
    </>
  );
}
