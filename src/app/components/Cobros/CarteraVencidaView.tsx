import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { formatearMoneda } from '../../utils/calculations';
import {
  type CarteraResponseDto,
  type ResultadoSeguimiento,
  traducirErrorCobranza,
} from '../../utils/cartera';
import { carteraApi } from './carteraApi';
import { ClienteCarteraSheet } from './ClienteCarteraSheet';

const ETIQUETA_RESULTADO: Record<ResultadoSeguimiento, string> = {
  sin_respuesta: 'Sin respuesta',
  contactado: 'Contactado',
  promesa_pago: 'Promesa de pago',
  solicita_prorroga: 'Prórroga',
  rechaza_pago: 'Rechaza pago',
  pagado: 'Reporta pagado',
  otro: 'Otro',
};

export function CarteraVencidaView() {
  const [estado, setEstado] = useState<'cargando' | 'error' | 'ok'>('cargando');
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<CarteraResponseDto | null>(null);

  const [busqueda, setBusqueda] = useState('');
  const [soloVencidos, setSoloVencidos] = useState(false);
  const [bucket, setBucket] = useState<string>('todos');
  const [sinContactoDias, setSinContactoDias] = useState<string>('todos');
  const [soloPromesaIncumplida, setSoloPromesaIncumplida] = useState(false);
  const [clienteActivoId, setClienteActivoId] = useState<string | null>(null);

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) {
      setEstado('cargando');
      setError(null);
    }
    try {
      const res = await carteraApi.obtenerCartera();
      setData(res);
      setEstado('ok');
      setError(null);
    } catch (err) {
      if (!silencioso) {
        setError(traducirErrorCobranza(err));
        setEstado('error');
      }
    }
  }, []);

  useEffect(() => {
    cargar(false);
  }, [cargar]);

  const clientesFiltrados = useMemo(() => {
    if (!data) return [];
    let list = data.clientes;
    if (soloVencidos) {
      list = list.filter((c) => c.vencido > 0.005);
    }
    if (busqueda.trim()) {
      const needle = busqueda.trim().toLowerCase();
      list = list.filter((c) => c.cliente_nombre.toLowerCase().includes(needle));
    }
    if (bucket !== 'todos') {
      if (bucket === '1_30') list = list.filter((c) => c.bucket_1_30 > 0.005);
      else if (bucket === '31_60') list = list.filter((c) => c.bucket_31_60 > 0.005);
      else if (bucket === '61_90') list = list.filter((c) => c.bucket_61_90 > 0.005);
      else if (bucket === '91_mas') list = list.filter((c) => c.bucket_91_mas > 0.005);
      else if (bucket === 'por_vencer') list = list.filter((c) => c.por_vencer > 0.005);
      else if (bucket === 'sin_fecha') list = list.filter((c) => c.sin_fecha > 0.005);
    }
    if (sinContactoDias !== 'todos') {
      const minDias = Number(sinContactoDias);
      list = list.filter((c) => c.dias_sin_contacto === null || c.dias_sin_contacto >= minDias);
    }
    if (soloPromesaIncumplida) {
      list = list.filter((c) => c.tiene_promesa_incumplida);
    }
    return list;
  }, [data, soloVencidos, busqueda, bucket, sinContactoDias, soloPromesaIncumplida]);

  const exportarExcel = () => {
    if (!data) return;
    const filas = clientesFiltrados.map((c) => ({
      Cliente: c.cliente_nombre,
      'Saldo total': c.saldo_total,
      Vencido: c.vencido,
      '1-30 días': c.bucket_1_30,
      '31-60 días': c.bucket_31_60,
      '61-90 días': c.bucket_61_90,
      '+90 días': c.bucket_91_mas,
      'Por vencer': c.por_vencer,
      'Sin fecha pactada': c.sin_fecha,
      'Último contacto': c.ultimo_contacto_fecha ? c.ultimo_contacto_fecha.slice(0, 10) : 'Sin contacto',
      'Días sin contacto': c.dias_sin_contacto ?? '',
      Resultado: c.ultimo_contacto_resultado ? ETIQUETA_RESULTADO[c.ultimo_contacto_resultado] : '',
      'Promesa fecha': c.promesa_activa?.promesa_fecha || '',
      'Promesa monto': c.promesa_activa?.promesa_monto ?? '',
      'Promesa estatus': c.promesa_activa?.estatus || '',
      'Próxima acción': c.proxima_accion || '',
    }));
    const ws = XLSX.utils.json_to_sheet(filas);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cartera Vencida');
    XLSX.writeFile(wb, `cartera_cobranza_${data.fecha_corte}.xlsx`);
  };

  if (estado === 'cargando') {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
        Cargando cartera de cobranza...
      </div>
    );
  }

  if (estado === 'error') {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-sm text-destructive">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">No se pudo cargar la cartera de cobranza</div>
            <div className="text-xs opacity-90">{error || 'Error de red o servidor'}</div>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={() => cargar(false)}>
          <RefreshCw className="w-4 h-4 mr-1.5" /> Reintentar
        </Button>
      </div>
    );
  }

  const r = data?.resumen;

  return (
    <div className="space-y-4">
      {/* Tarjetas de resumen */}
      {r && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="text-xs text-muted-foreground flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-destructive" /> Total vencido
            </div>
            <div className="text-lg sm:text-xl font-mono font-bold text-destructive mt-1">
              {formatearMoneda(r.total_vencido)}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {r.clientes_con_vencido} cliente{r.clientes_con_vencido === 1 ? '' : 's'}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="text-xs text-muted-foreground">1-30 / 31-60 días</div>
            <div className="text-sm font-mono font-bold text-foreground mt-1">
              {formatearMoneda(r.bucket_1_30)}
            </div>
            <div className="text-xs font-mono text-muted-foreground mt-0.5">
              31-60: {formatearMoneda(r.bucket_31_60)}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="text-xs text-muted-foreground">61-90 / +90 días</div>
            <div className="text-sm font-mono font-bold text-foreground mt-1">
              {formatearMoneda(r.bucket_61_90)}
            </div>
            <div className="text-xs font-mono text-destructive mt-0.5">
              +90: {formatearMoneda(r.bucket_91_mas)}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-3.5">
            <div className="text-xs text-muted-foreground">Por vencer / Sin fecha</div>
            <div className="text-sm font-mono font-bold text-foreground mt-1">
              {formatearMoneda(r.por_vencer)}
            </div>
            <div className="text-xs font-mono text-muted-foreground mt-0.5">
              Sin fecha: {formatearMoneda(r.sin_fecha)}
            </div>
          </div>
        </div>
      )}

      {r && (r.cotizaciones_sin_cliente ?? 0) > 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-card px-4 py-2.5 flex items-center gap-2 text-xs text-foreground">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Hay <strong>{r.cotizaciones_sin_cliente}</strong> cotización
            {r.cotizaciones_sin_cliente === 1 ? '' : 'es'} aprobada
            {r.cotizaciones_sin_cliente === 1 ? '' : 's'} sin cliente asignado (excluidas de la cartera por cliente).
          </span>
        </div>
      )}

      {/* Barra de filtros y acciones */}
      <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-muted-foreground absolute left-2.5 top-2.5" />
            <Input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar cliente por nombre..."
              className="pl-8"
            />
          </div>

          <Select value={bucket} onValueChange={setBucket}>
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Antigüedad" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos los plazos</SelectItem>
              <SelectItem value="1_30">1-30 días</SelectItem>
              <SelectItem value="31_60">31-60 días</SelectItem>
              <SelectItem value="61_90">61-90 días</SelectItem>
              <SelectItem value="91_mas">+90 días</SelectItem>
              <SelectItem value="por_vencer">Por vencer</SelectItem>
              <SelectItem value="sin_fecha">Sin fecha pactada</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sinContactoDias} onValueChange={setSinContactoDias}>
            <SelectTrigger className="w-[175px]">
              <SelectValue placeholder="Contacto" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Cualquier contacto</SelectItem>
              <SelectItem value="7">Sin contacto &gt; 7 días</SelectItem>
              <SelectItem value="15">Sin contacto &gt; 15 días</SelectItem>
              <SelectItem value="30">Sin contacto &gt; 30 días</SelectItem>
            </SelectContent>
          </Select>

          <Button variant="outline" size="sm" onClick={exportarExcel} disabled={clientesFiltrados.length === 0}>
            <Download className="w-4 h-4 mr-1.5" /> Exportar Excel
          </Button>
          <Button variant="ghost" size="sm" onClick={() => cargar(false)}>
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={soloVencidos}
              onChange={(e) => setSoloVencidos(e.target.checked)}
              className="rounded border-border"
            />
            <span>Solo con saldo vencido</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={soloPromesaIncumplida}
              onChange={(e) => setSoloPromesaIncumplida(e.target.checked)}
              className="rounded border-border"
            />
            <span>
              Promesa incumplida ({r?.promesas_incumplidas ?? 0})
            </span>
          </label>
          {r && r.promesas_vigentes > 0 && (
            <Badge variant="secondary" className="text-xs">
              {r.promesas_vigentes} promesa{r.promesas_vigentes === 1 ? '' : 's'} vigente{r.promesas_vigentes === 1 ? '' : 's'}
            </Badge>
          )}
        </div>
      </div>

      {/* Tabla / lista de clientes */}
      {clientesFiltrados.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-primary mx-auto" />
          <div className="font-semibold text-foreground">Sin clientes en este filtro</div>
          <p className="text-sm text-muted-foreground">
            Ajusta los filtros o el término de búsqueda para ver otros clientes con saldo.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Cliente</th>
                  <th className="text-right px-3 py-3 font-medium">Vencido</th>
                  <th className="text-right px-3 py-3 font-medium hidden lg:table-cell">1-30 d</th>
                  <th className="text-right px-3 py-3 font-medium hidden lg:table-cell">31-60 d</th>
                  <th className="text-right px-3 py-3 font-medium hidden xl:table-cell">61-90 d</th>
                  <th className="text-right px-3 py-3 font-medium hidden xl:table-cell">+90 d</th>
                  <th className="text-right px-3 py-3 font-medium hidden md:table-cell">Por vencer</th>
                  <th className="text-right px-3 py-3 font-medium hidden md:table-cell">Sin fecha</th>
                  <th className="text-left px-3 py-3 font-medium hidden sm:table-cell">Último contacto</th>
                  <th className="text-left px-3 py-3 font-medium hidden md:table-cell">Promesa / Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {clientesFiltrados.map((c) => (
                  <tr
                    key={c.cliente_id}
                    onClick={() => setClienteActivoId(c.cliente_id)}
                    className="hover:bg-muted/40 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span>{c.cliente_nombre}</span>
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>Saldo: {formatearMoneda(c.saldo_total)}</span>
                        {c.tiene_anomalia_plan && (
                          <Badge variant="destructive" className="text-[10px]">
                            Plan excede saldo
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right font-mono font-bold">
                      {c.vencido > 0.005 ? (
                        <span className="text-destructive inline-flex items-center gap-1 justify-end">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          {formatearMoneda(c.vencido)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{formatearMoneda(0)}</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden lg:table-cell">
                      {formatearMoneda(c.bucket_1_30)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden lg:table-cell">
                      {formatearMoneda(c.bucket_31_60)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden xl:table-cell">
                      {formatearMoneda(c.bucket_61_90)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden xl:table-cell">
                      {formatearMoneda(c.bucket_91_mas)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden md:table-cell">
                      {formatearMoneda(c.por_vencer)}
                    </td>
                    <td className="px-3 py-3 text-right font-mono hidden md:table-cell">
                      {formatearMoneda(c.sin_fecha)}
                    </td>
                    <td className="px-3 py-3 text-xs hidden sm:table-cell">
                      {c.ultimo_contacto_fecha ? (
                        <div>
                          <div className="font-medium text-foreground flex items-center gap-1">
                            <Clock className="w-3 h-3 text-muted-foreground" />
                            {c.dias_sin_contacto === 0 ? 'Hoy' : `Hace ${c.dias_sin_contacto} d`}
                          </div>
                          {c.ultimo_contacto_resultado && (
                            <div className="text-muted-foreground">
                              {ETIQUETA_RESULTADO[c.ultimo_contacto_resultado]}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">Sin contacto</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs hidden md:table-cell">
                      {c.promesa_activa && (
                        <Badge
                          variant={
                            c.promesa_activa.estatus === 'incumplida'
                              ? 'destructive'
                              : c.promesa_activa.estatus === 'cumplida'
                                ? 'default'
                                : 'secondary'
                          }
                          className="mb-1 text-[11px]"
                        >
                          {c.promesa_activa.estatus === 'incumplida'
                            ? 'Incumplida'
                            : c.promesa_activa.estatus === 'cumplida'
                              ? 'Cumplida'
                              : 'Promesa'}{' '}
                          · {c.promesa_activa.promesa_fecha}
                        </Badge>
                      )}
                      {c.proxima_accion && (
                        <div className="text-muted-foreground truncate max-w-[180px]">
                          {c.proxima_accion}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ClienteCarteraSheet
        clienteId={clienteActivoId}
        onOpenChange={(open) => {
          if (!open) setClienteActivoId(null);
        }}
        onCarteraActualizada={() => cargar(true)}
      />
    </div>
  );
}
