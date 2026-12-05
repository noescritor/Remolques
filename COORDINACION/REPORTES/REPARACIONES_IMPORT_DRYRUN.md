# Reporte Dry-Run — Importación Histórica de Reparaciones (Bloque D1)

> **Solo lectura / dry-run:** no se escribió en producción ni se importaron abonos ni adeudos.
> Por privacidad, este archivo solo contiene **conteos agregados**. El detalle por fila quedó fuera de git en `COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv`.

## 1. Resumen de hojas leídas

| Hoja | Filas con datos |
|---|---:|
| LISTA GENERAL #9 | 198 |
| REPARACIONES PENDIENTES | 16 |
| GARANTIAS | 51 |
| **Total filas analizadas** | **265** |

## 2. Normalización aplicada en el dry-run

- **Registros listos para crear en `reparaciones` (desde LISTA GENERAL #9):** 135
- **Valores `S/P` / `S/N` convertidos a vacío:** 3
- **Filas con encoding dañado corregido:** 0
- **Nombres distintos detectados (brutos):** 98 (claves normalizadas: 98)
- **Pares de posibles variantes de nombre propuestas (sin fusionar):** 14 (listados en el CSV fuera de git)
- **NIV repetidos dentro del lote limpio:** 0

## 3. Problemas detectados por tipo

| Tipo de problema | Cantidad |
|---|---:|
| `sin_cliente` | 62 |
| `sin_fecha_entrada` | 61 |
| `sin_tipo_unidad` | 61 |
| `sin_trabajo` | 61 |
| `fecha_entrada_invalida` | 3 |
| `fecha_salida_invalida` | 2 |

## 4. Validación contra base desechable local

- OK en BD local `rev_rep_d1` (transacción revertida con ROLLBACK): 135/135 reparaciones limpias creadas con `crear_reparacion`, 0 errores.

## 5. Ubicación del CSV con detalle por fila (fuera de git)

- `COORDINACION/REPARACIONES_IMPORT/problemas_por_fila.csv` (ignorado en `.gitignore`).
