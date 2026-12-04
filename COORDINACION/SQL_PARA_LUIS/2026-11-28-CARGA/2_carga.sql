-- 2_carga.sql — Carga inicial única de equipos agrupados en proyectos (una sola transacción, idempotente)
-- Lote: carga_inicial_2026_11_28
-- Organización objetivo: 00000000-0000-0000-0000-000000000001
-- Total proyectos en lote: 60 | Total equipos en lote: 102
-- NOTA: No modifica clientes existentes, órdenes previas ni proyectos previos. Correr dos veces no duplica nada.

BEGIN;

DO $carga$
DECLARE
  v_org UUID := '00000000-0000-0000-0000-000000000001'::uuid;
  v_lote TEXT := 'carga_inicial_2026_11_28';
  v_payload JSONB := $json_lote$
[
  {
    "proyecto_clave": "CLI::GERMAIN RAMIREZ SALAZAR::2026-02-09",
    "proyecto_nombre": "GERMAIN RAMIREZ SALAZAR — 4 Plataformas + 2 Dollys",
    "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
    "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 1,
    "fecha_pedido": "2026-02-09",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 1,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #1 (Germain #5)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-03",
            "nota": "Plan 19-nov: 03/11"
          },
          {
            "grupo": "principal",
            "orden": 11,
            "nombre_catalogo": "Aire",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 2,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #2 (Germain #6)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-03",
            "nota": "Plan 19-nov: 03/11"
          },
          {
            "grupo": "principal",
            "orden": 11,
            "nombre_catalogo": "Aire",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 3,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #3 (Germain #7)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          },
          {
            "grupo": "principal",
            "orden": 11,
            "nombre_catalogo": "Aire",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          },
          {
            "grupo": "principal",
            "orden": 12,
            "nombre_catalogo": "Piso",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 4,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #4 (Germain #8)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 9,
            "nombre_catalogo": "Pintura",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-02",
            "nota": "Plan 19-nov: 02/11"
          },
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-06",
            "nota": "Plan 19-nov: 06/11"
          },
          {
            "grupo": "principal",
            "orden": 12,
            "nombre_catalogo": "Piso",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-18",
            "nota": "Plan 19-nov: 18/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 75,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #1 (Germain Ramirez #3)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": null,
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 9,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-03",
            "nota": "Plan 19-nov: 03/11"
          },
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Aire",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 76,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "GERMAIN RAMIREZ SALAZAR #2 (Germain Ramirez #4)",
        "por_confirmar": false,
        "cliente_nombre": "GERMAIN RAMIREZ SALAZAR",
        "cliente_norm": "GERMAIN RAMIREZ SALAZAR",
        "modelo": null,
        "fecha_pedido": "2026-02-09",
        "estado_inicial": "En Producción",
        "material_faltante": "1 Porta loderas, 2 Ejes.",
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Retráctil y ejes",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          },
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Escoreado y lavado",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          },
          {
            "grupo": "principal",
            "orden": 7,
            "nombre_catalogo": "Primer",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-18",
            "nota": "Plan 19-nov: 18/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::AGUSTIN ANDRADE LOZADA::2026-02-12",
    "proyecto_nombre": "AGUSTIN ANDRADE LOZADA — 2 Plataformas",
    "cliente_nombre": "AGUSTIN ANDRADE LOZADA",
    "cliente_norm": "AGUSTIN ANDRADE LOZADA",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 5,
    "fecha_pedido": "2026-02-12",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 5,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "AGUSTIN ANDRADE LOZADA #1 (Agustin Andrade #1)",
        "por_confirmar": false,
        "cliente_nombre": "AGUSTIN ANDRADE LOZADA",
        "cliente_norm": "AGUSTIN ANDRADE LOZADA",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-12",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-10",
            "nota": "Plan 19-nov: 10/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 6,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "AGUSTIN ANDRADE LOZADA #2 (Agustin Andrade #2)",
        "por_confirmar": false,
        "cliente_nombre": "AGUSTIN ANDRADE LOZADA",
        "cliente_norm": "AGUSTIN ANDRADE LOZADA",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-02-12",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ALMA LORENA GUERRA::2026-08-19",
    "proyecto_nombre": "ALMA LORENA GUERRA — Plataforma 43FT 3EJES",
    "cliente_nombre": "ALMA LORENA GUERRA",
    "cliente_norm": "ALMA LORENA GUERRA",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 7,
    "fecha_pedido": "2026-08-19",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 7,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ALMA LORENA GUERRA #1 (Juan Garrido 43 Ft.)",
        "por_confirmar": false,
        "cliente_nombre": "ALMA LORENA GUERRA",
        "cliente_norm": "ALMA LORENA GUERRA",
        "modelo": "43FT 3EJES",
        "fecha_pedido": "2026-08-19",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::CARLOS CASTILLO HERNANDEZ::2026-07-01",
    "proyecto_nombre": "CARLOS CASTILLO HERNANDEZ — 2 Plataformas",
    "cliente_nombre": "CARLOS CASTILLO HERNANDEZ",
    "cliente_norm": "CARLOS CASTILLO HERNANDEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 8,
    "fecha_pedido": "2026-07-01",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 8,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "CARLOS CASTILLO HERNANDEZ #1",
        "por_confirmar": false,
        "cliente_nombre": "CARLOS CASTILLO HERNANDEZ",
        "cliente_norm": "CARLOS CASTILLO HERNANDEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-07-01",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 12,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "CARLOS CASTILLO HERNANDEZ #2",
        "por_confirmar": false,
        "cliente_nombre": "CARLOS CASTILLO HERNANDEZ",
        "cliente_norm": "CARLOS CASTILLO HERNANDEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-07-01",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV::RIFA DIC 2026::2026-10-27",
    "proyecto_nombre": "RIFA DIC 2026 (3 equipos)",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 9,
    "fecha_pedido": "2026-10-27",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 9,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "RIFA DIC 2026 # 1",
        "por_confirmar": false,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-27",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 10,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "RIFA DIC 2026 # 2",
        "por_confirmar": false,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": "40 FT 2 EJES",
        "fecha_pedido": "2026-10-27",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 78,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "RIFA DIC 2026",
        "por_confirmar": false,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": "2026-10-27",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::JORGE GONZALEZ HERNANDEZ::2026-09-09",
    "proyecto_nombre": "JORGE GONZALEZ HERNANDEZ — 2 Plataformas",
    "cliente_nombre": "JORGE GONZALEZ HERNANDEZ",
    "cliente_norm": "JORGE GONZALEZ HERNANDEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 11,
    "fecha_pedido": "2026-09-09",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 11,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JORGE GONZALEZ HERNANDEZ #1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "JORGE GONZALEZ HERNANDEZ",
        "cliente_norm": "JORGE GONZALEZ HERNANDEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "En producción pero no está en el plan: puede repetir a uno con apodo",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 16,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JORGE GONZALEZ HERNANDEZ #2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "JORGE GONZALEZ HERNANDEZ",
        "cliente_norm": "JORGE GONZALEZ HERNANDEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "En producción pero no está en el plan: puede repetir a uno con apodo",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ALMA LORENA GUERRA::2026-11-19",
    "proyecto_nombre": "ALMA LORENA GUERRA — Plataforma 43FT 3 EJES",
    "cliente_nombre": "ALMA LORENA GUERRA",
    "cliente_norm": "ALMA LORENA GUERRA",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 13,
    "fecha_pedido": "2026-11-19",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 13,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ALMA LORENA GUERRA",
        "por_confirmar": false,
        "cliente_nombre": "ALMA LORENA GUERRA",
        "cliente_norm": "ALMA LORENA GUERRA",
        "modelo": "43FT 3 EJES",
        "fecha_pedido": "2026-11-19",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ERIK CASTRO CASTELAN::2026-11-12",
    "proyecto_nombre": "ERIK CASTRO CASTELAN — Plataforma 43FT 3 EJES",
    "cliente_nombre": "ERIK CASTRO CASTELAN",
    "cliente_norm": "ERIK CASTRO CASTELAN",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 14,
    "fecha_pedido": "2026-11-12",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 14,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ERIK CASTRO CASTELAN #1 (Erick Martinez 43 Ft.) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "ERIK CASTRO CASTELAN",
        "cliente_norm": "ERIK CASTRO CASTELAN",
        "modelo": "43FT 3 EJES",
        "fecha_pedido": "2026-11-12",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Erick Martinez 43 Ft.» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ERIK CASTRO CASTELAN::2026-11-19",
    "proyecto_nombre": "ERIK CASTRO CASTELAN — Plataforma 43FT 3 EJES",
    "cliente_nombre": "ERIK CASTRO CASTELAN",
    "cliente_norm": "ERIK CASTRO CASTELAN",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 15,
    "fecha_pedido": "2026-11-19",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 15,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ERIK CASTRO CASTELAN #2",
        "por_confirmar": false,
        "cliente_nombre": "ERIK CASTRO CASTELAN",
        "cliente_norm": "ERIK CASTRO CASTELAN",
        "modelo": "43FT 3 EJES",
        "fecha_pedido": "2026-11-19",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::FRANCISCO GONZALEZ::2026-09-15",
    "proyecto_nombre": "FRANCISCO GONZALEZ — 4 Plataformas",
    "cliente_nombre": "FRANCISCO GONZALEZ",
    "cliente_norm": "FRANCISCO GONZALEZ",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 17,
    "fecha_pedido": "2026-09-15",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 17,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "FRANCISCO GONZALEZ #1 (Frago #1) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "FRANCISCO GONZALEZ",
        "cliente_norm": "FRANCISCO GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-15",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Frago #1» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Acabado y extras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-02",
            "nota": "Plan 19-nov: 02/11"
          },
          {
            "grupo": "principal",
            "orden": 7,
            "nombre_catalogo": "Escoreado y lavado",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          },
          {
            "grupo": "principal",
            "orden": 9,
            "nombre_catalogo": "Pintura",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 18,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "FRANCISCO GONZALEZ #2 (Frago #2) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "FRANCISCO GONZALEZ",
        "cliente_norm": "FRANCISCO GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-15",
        "estado_inicial": "En Producción",
        "material_faltante": "Caja de herramientas.",
        "por_que": "Se supone que es «Frago #2» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "IPR",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-02",
            "nota": "Plan 19-nov: 02/11"
          },
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Perchas",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          },
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Acabado y extras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-06",
            "nota": "Plan 19-nov: 06/11"
          },
          {
            "grupo": "principal",
            "orden": 7,
            "nombre_catalogo": "Escoreado y lavado",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          },
          {
            "grupo": "principal",
            "orden": 9,
            "nombre_catalogo": "Pintura",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 19,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "FRANCISCO GONZALEZ #3 (Frago #3) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "FRANCISCO GONZALEZ",
        "cliente_norm": "FRANCISCO GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-15",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Frago #3» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 20,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "FRANCISCO GONZALEZ #4 (Frago #4) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "FRANCISCO GONZALEZ",
        "cliente_norm": "FRANCISCO GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-15",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Frago #4» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GENARO GONZALEZ GUZMAN::2025-12-11",
    "proyecto_nombre": "GENARO GONZALEZ GUZMAN — Plataforma 40FT 2EJES",
    "cliente_nombre": "GENARO GONZALEZ GUZMAN",
    "cliente_norm": "GENARO GONZALEZ GUZMAN",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 21,
    "fecha_pedido": "2025-12-11",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 21,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GENARO GONZALEZ GUZMAN # 2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "GENARO GONZALEZ GUZMAN",
        "cliente_norm": "GENARO GONZALEZ GUZMAN",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2025-12-11",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "El otro se supone que ya está en el sistema",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GUILLERMO CUEVAS::2026-05-01",
    "proyecto_nombre": "GUILLERMO CUEVAS — Plataforma 42FT 3EJES",
    "cliente_nombre": "GUILLERMO CUEVAS",
    "cliente_norm": "GUILLERMO CUEVAS",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 22,
    "fecha_pedido": "2026-05-01",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 22,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GUILLERMO CUEVAS # 1 (Guillermo Cuevas)",
        "por_confirmar": false,
        "cliente_nombre": "GUILLERMO CUEVAS",
        "cliente_norm": "GUILLERMO CUEVAS",
        "modelo": "42FT 3EJES",
        "fecha_pedido": "2026-05-01",
        "estado_inicial": "En Producción",
        "material_faltante": "1 Perno rey Holland 3/8\", 40 Cargadores IPR de 4\", Riel logistico.",
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "IPR",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-10",
            "nota": "Plan 19-nov: 10/11"
          },
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Perchas",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::DOROTEO ORTEGA PINA::2026-11-10",
    "proyecto_nombre": "DOROTEO ORTEGA PIÑA — Plataforma 40FT 2EJES",
    "cliente_nombre": "DOROTEO ORTEGA PIÑA",
    "cliente_norm": "DOROTEO ORTEGA PINA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 23,
    "fecha_pedido": "2026-11-10",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 23,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "DOROTEO ORTEGA PIÑA # 1",
        "por_confirmar": false,
        "cliente_nombre": "DOROTEO ORTEGA PIÑA",
        "cliente_norm": "DOROTEO ORTEGA PINA",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-11-10",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::SAUL SALAS ROSAS::2026-10-19",
    "proyecto_nombre": "SAUL SALAS ROSAS — 4 Plataformas + 2 Dollys",
    "cliente_nombre": "SAUL SALAS ROSAS",
    "cliente_norm": "SAUL SALAS ROSAS",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 24,
    "fecha_pedido": "2026-10-19",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 24,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "SAUL SALAS ROSAS #1 (Saul Salas #1)",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-10-21",
            "nota": "Plan 19-nov: 21/10"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          },
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "IPR",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 25,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "SAUL SALAS ROSAS #2 (Saul Salas #2)",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-10-23",
            "nota": "Plan 19-nov: 23/10"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-06",
            "nota": "Plan 19-nov: 06/11"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          },
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "IPR",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 26,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "SAUL SALAS ROSAS #3 (Saul Salas #3)",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-03",
            "nota": "Plan 19-nov: 03/11"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-10",
            "nota": "Plan 19-nov: 10/11"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 27,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "SAUL SALAS ROSAS #4 (Saul Salas #4)",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-04",
            "nota": "Plan 19-nov: 04/11"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 73,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "SAUL SALAS ROSAS #1",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": null,
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 74,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "SAUL SALAS ROSAS #2",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": null,
        "fecha_pedido": "2026-10-19",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::SAUL SALAS ROSAS::2026-11-05",
    "proyecto_nombre": "SAUL SALAS ROSAS — Plataforma 40FT 2EJES",
    "cliente_nombre": "SAUL SALAS ROSAS",
    "cliente_norm": "SAUL SALAS ROSAS",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 28,
    "fecha_pedido": "2026-11-05",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 28,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "SAUL SALAS ROSAS #5 (Saul Salas #5)",
        "por_confirmar": false,
        "cliente_nombre": "SAUL SALAS ROSAS",
        "cliente_norm": "SAUL SALAS ROSAS",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-11-05",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-06",
            "nota": "Plan 19-nov: 06/11"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::IRENE YANEZ MARQUEZ::2026-09-09",
    "proyecto_nombre": "IRENE YAÑEZ MARQUEZ — 2 Plataformas",
    "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
    "cliente_norm": "IRENE YANEZ MARQUEZ",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 29,
    "fecha_pedido": "2026-09-09",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 29,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "IRENE YAÑEZ MARQUEZ #1 (SHOTES #4) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «SHOTES #4» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          },
          {
            "grupo": "principal",
            "orden": 11,
            "nombre_catalogo": "Aire",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 30,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "IRENE YAÑEZ MARQUEZ #2 (SHOTES #3) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-09-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «SHOTES #3» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Luz",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          },
          {
            "grupo": "principal",
            "orden": 11,
            "nombre_catalogo": "Aire",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GABRIEL GONZALEZ / JOSUE GONZALEZ::2026-10-30",
    "proyecto_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ — 2 Plataformas",
    "cliente_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
    "cliente_norm": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 31,
    "fecha_pedido": "2026-10-30",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 31,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GABRIEL GONZALEZ / JOSUE GONZALEZ #1",
        "por_confirmar": false,
        "cliente_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "cliente_norm": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-30",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 34,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "GABRIEL GONZALEZ / JOSUE GONZALEZ #2",
        "por_confirmar": false,
        "cliente_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "cliente_norm": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-30",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ADRIAN RIOS FLORES::2026-10-16",
    "proyecto_nombre": "ADRIAN RIOS FLORES — Plataforma 7MTS",
    "cliente_nombre": "ADRIAN RIOS FLORES",
    "cliente_norm": "ADRIAN RIOS FLORES",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 32,
    "fecha_pedido": "2026-10-16",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 32,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ADRIAN RIOS FLORES (Adrian Rios (Plataforma))",
        "por_confirmar": false,
        "cliente_nombre": "ADRIAN RIOS FLORES",
        "cliente_norm": "ADRIAN RIOS FLORES",
        "modelo": "7MTS",
        "fecha_pedido": "2026-10-16",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": [
          {
            "raw": "Fase I armado de cuadro: 03/11",
            "fase": "Fase I armado de cuadro",
            "valor": "03/11",
            "motivo": "fase_no_existe_en_linea",
            "linea": "plataforma",
            "grupo": "principal"
          },
          {
            "raw": "Fase II ensamble de trabesaños: 11/11",
            "fase": "Fase II ensamble de trabesaños",
            "valor": "11/11",
            "motivo": "fase_no_existe_en_linea",
            "linea": "plataforma",
            "grupo": "principal"
          },
          {
            "raw": "Fase IV ensamble de pasamanos: 12/11",
            "fase": "Fase IV ensamble de pasamanos",
            "valor": "12/11",
            "motivo": "fase_no_existe_en_linea",
            "linea": "plataforma",
            "grupo": "principal"
          },
          {
            "raw": "Fase VII acabados: proceso",
            "fase": "Fase VII acabados",
            "valor": "proceso",
            "motivo": "fase_no_existe_en_linea",
            "linea": "plataforma",
            "grupo": "principal"
          }
        ]
      }
    ]
  },
  {
    "proyecto_clave": "CLI::HERACLIO AMADOR ALARCON::2026-10-28",
    "proyecto_nombre": "HERACLIO AMADOR ALARCON — 2 Plataformas",
    "cliente_nombre": "HERACLIO AMADOR ALARCON",
    "cliente_norm": "HERACLIO AMADOR ALARCON",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 33,
    "fecha_pedido": "2026-10-28",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 33,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "HERACLIO AMADOR ALARCON # 1",
        "por_confirmar": false,
        "cliente_nombre": "HERACLIO AMADOR ALARCON",
        "cliente_norm": "HERACLIO AMADOR ALARCON",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-28",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 35,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "HERACLIO AMADOR ALARCON #2",
        "por_confirmar": false,
        "cliente_nombre": "HERACLIO AMADOR ALARCON",
        "cliente_norm": "HERACLIO AMADOR ALARCON",
        "modelo": "40FT 2EJES",
        "fecha_pedido": "2026-10-28",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ABEL HERNANDEZ::2026-10-08",
    "proyecto_nombre": "ABEL HERNANDEZ — Plataforma 45FT 3EJES",
    "cliente_nombre": "ABEL HERNANDEZ",
    "cliente_norm": "ABEL HERNANDEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 36,
    "fecha_pedido": "2026-10-08",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 36,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ABEL HERNANDEZ",
        "por_confirmar": false,
        "cliente_nombre": "ABEL HERNANDEZ",
        "cliente_norm": "ABEL HERNANDEZ",
        "modelo": "45FT 3EJES",
        "fecha_pedido": "2026-10-08",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::OSCAR ORTEGA DE LA FUENTE::2026-11-17",
    "proyecto_nombre": "OSCAR ORTEGA DE LA FUENTE — Plataforma 45FT 3EJES",
    "cliente_nombre": "OSCAR ORTEGA DE LA FUENTE",
    "cliente_norm": "OSCAR ORTEGA DE LA FUENTE",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 37,
    "fecha_pedido": "2026-11-17",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 37,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "OSCAR ORTEGA DE LA FUENTE (Ortega 45 Ft.) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "OSCAR ORTEGA DE LA FUENTE",
        "cliente_norm": "OSCAR ORTEGA DE LA FUENTE",
        "modelo": "45FT 3EJES",
        "fecha_pedido": "2026-11-17",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Ortega 45 Ft.» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::EFREN MUNOZ AGUILAR::SIN_FECHA",
    "proyecto_nombre": "EFREN MUÑOZ AGUILAR — Plataforma 40FT 2EJES · POR CONFIRMAR",
    "cliente_nombre": "EFREN MUÑOZ AGUILAR",
    "cliente_norm": "EFREN MUNOZ AGUILAR",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 38,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 38,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "EFREN MUÑOZ AGUILAR",
        "por_confirmar": false,
        "cliente_nombre": "EFREN MUÑOZ AGUILAR",
        "cliente_norm": "EFREN MUNOZ AGUILAR",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::RICARDO MARTINEZ::SIN_FECHA",
    "proyecto_nombre": "RICARDO MARTINEZ — 1 Plataforma + 1 Dolly · POR CONFIRMAR",
    "cliente_nombre": "RICARDO MARTINEZ",
    "cliente_norm": "RICARDO MARTINEZ",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 81,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 39,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "RICARDO MARTINEZ",
        "por_confirmar": false,
        "cliente_nombre": "RICARDO MARTINEZ",
        "cliente_norm": "RICARDO MARTINEZ",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 81,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "RICARDO MARTINEZ · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "RICARDO MARTINEZ",
        "cliente_norm": "RICARDO MARTINEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Se carga el pedido nuevo; la reparación del plan se deja fuera",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::JAVIER PASTEN::SIN_FECHA",
    "proyecto_nombre": "JAVIER PASTEN — 2 Plataformas + 1 Dolly · POR CONFIRMAR",
    "cliente_nombre": "JAVIER PASTEN",
    "cliente_norm": "JAVIER PASTEN",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 40,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 40,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JAVIER PASTEN # 1",
        "por_confirmar": false,
        "cliente_nombre": "JAVIER PASTEN",
        "cliente_norm": "JAVIER PASTEN",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 41,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JAVIER PASTEN # 2",
        "por_confirmar": false,
        "cliente_nombre": "JAVIER PASTEN",
        "cliente_norm": "JAVIER PASTEN",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 84,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "JAVIER PASTEN",
        "por_confirmar": false,
        "cliente_nombre": "JAVIER PASTEN",
        "cliente_norm": "JAVIER PASTEN",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::TRANSPORTES DYDE::SIN_FECHA",
    "proyecto_nombre": "TRANSPORTES DYDE — 2 Plataformas · POR CONFIRMAR",
    "cliente_nombre": "TRANSPORTES DYDE",
    "cliente_norm": "TRANSPORTES DYDE",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 42,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 42,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "TRANSPORTES DYDE #1",
        "por_confirmar": false,
        "cliente_nombre": "TRANSPORTES DYDE",
        "cliente_norm": "TRANSPORTES DYDE",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 43,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "TRANSPORTES DYDE #2",
        "por_confirmar": false,
        "cliente_nombre": "TRANSPORTES DYDE",
        "cliente_norm": "TRANSPORTES DYDE",
        "modelo": "40FT 2EJES",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ALFREDO SANCHEZ::SIN_FECHA",
    "proyecto_nombre": "ALFREDO SANCHEZ — Plataforma · POR CONFIRMAR",
    "cliente_nombre": "ALFREDO SANCHEZ",
    "cliente_norm": "ALFREDO SANCHEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 44,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 44,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "ALFREDO SANCHEZ (ALFREDO SANCHEZ (Blanca 3 Ejes.))",
        "por_confirmar": false,
        "cliente_nombre": "ALFREDO SANCHEZ",
        "cliente_norm": "ALFREDO SANCHEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::PAPA DE SAUL ORTEGA::SIN_FECHA",
    "proyecto_nombre": "PAPA DE SAUL ORTEGA — Plataforma · POR CONFIRMAR",
    "cliente_nombre": "PAPA DE SAUL ORTEGA",
    "cliente_norm": "PAPA DE SAUL ORTEGA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 45,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 45,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "PAPA DE SAUL ORTEGA (SAUL ORTEGA (Rojo 3 Ejes.)) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "PAPA DE SAUL ORTEGA",
        "cliente_norm": "PAPA DE SAUL ORTEGA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «SAUL ORTEGA (Rojo 3 Ejes.)» del plan",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::BUITRES::SIN_FECHA",
    "proyecto_nombre": "BUITRES — 2 Plataformas · POR CONFIRMAR",
    "cliente_nombre": "BUITRES",
    "cliente_norm": "BUITRES",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 46,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 46,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "BUITRES #2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "BUITRES",
        "cliente_norm": "BUITRES",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 47,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "BUITRES #1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "BUITRES",
        "cliente_norm": "BUITRES",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::48",
    "proyecto_nombre": "Stock #1 · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 48,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 48,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "Stock #1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Corte",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::CAMORRA::SIN_FECHA",
    "proyecto_nombre": "CAMORRA — 2 Plataformas · POR CONFIRMAR",
    "cliente_nombre": "CAMORRA",
    "cliente_norm": "CAMORRA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 49,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 49,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "CAMORRA #2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "CAMORRA",
        "cliente_norm": "CAMORRA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": "2 Suspensión Hendrickson alta, 2 Par de Patin Holland, 1 Burro laminado a 1.20m, 2 Ejes Fleet Master.",
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Perchas",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 50,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "CAMORRA #1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "CAMORRA",
        "cliente_norm": "CAMORRA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": "2 Par de Patin Holland, 2 Ejes Fleet Master.",
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Acabado y extras",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::RUBEN DARIO ORTEGA::SIN_FECHA",
    "proyecto_nombre": "RUBEN DARIO ORTEGA — Plataforma 42 FT · POR CONFIRMAR",
    "cliente_nombre": "RUBEN DARIO ORTEGA",
    "cliente_norm": "RUBEN DARIO ORTEGA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 51,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 51,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "RUBEN DARIO ORTEGA · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "RUBEN DARIO ORTEGA",
        "cliente_norm": "RUBEN DARIO ORTEGA",
        "modelo": "42 FT",
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Solo aparece en Hoja1",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::RUBEN ALVARADO::SIN_FECHA",
    "proyecto_nombre": "RUBEN ALVARADO — 2 Góndolas · POR CONFIRMAR",
    "cliente_nombre": "RUBEN ALVARADO",
    "cliente_norm": "RUBEN ALVARADO",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 52,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 52,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "RUBEN ALVARADO #1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "RUBEN ALVARADO",
        "cliente_norm": "RUBEN ALVARADO",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": "2 Suspensión Hendrickson Alta.",
        "por_que": "Fases tomadas del plan; el concentrado dice otra cosa",
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Suspensión, ejes y patines",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          },
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Acabados",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-05",
            "nota": "Plan 19-nov: 05/11"
          },
          {
            "grupo": "principal",
            "orden": 8,
            "nombre_catalogo": "Escoreado y lavado",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-10",
            "nota": "Plan 19-nov: 10/11"
          },
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Pintura",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          }
        ],
        "fases_no_empatadas": []
      },
      {
        "renglon": 53,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "RUBEN ALVARADO #2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "RUBEN ALVARADO",
        "cliente_norm": "RUBEN ALVARADO",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Fases tomadas del plan; el concentrado dice otra cosa",
        "fases": [
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Dispositivo",
            "estado": "terminada",
            "fecha_propuesta": "2026-10-02",
            "nota": "Plan 19-nov: 02/10"
          },
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Armado de baras",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          },
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "Jalón y cajones para tina",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-17",
            "nota": "Plan 19-nov: 17/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ALFREDO SILVA::2026-03-25",
    "proyecto_nombre": "ALFREDO SILVA — 3 Góndolas",
    "cliente_nombre": "ALFREDO SILVA",
    "cliente_norm": "ALFREDO SILVA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 54,
    "fecha_pedido": "2026-03-25",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 54,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "ALFREDO SILVA # 1",
        "por_confirmar": false,
        "cliente_nombre": "ALFREDO SILVA",
        "cliente_norm": "ALFREDO SILVA",
        "modelo": "35M3",
        "fecha_pedido": "2026-03-25",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 55,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "ALFREDO SILVA # 2",
        "por_confirmar": false,
        "cliente_nombre": "ALFREDO SILVA",
        "cliente_norm": "ALFREDO SILVA",
        "modelo": "35M3",
        "fecha_pedido": "2026-03-25",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 58,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "ALFREDO SILVA # 2 (renglón repetido 2) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "ALFREDO SILVA",
        "cliente_norm": "ALFREDO SILVA",
        "modelo": "35M3",
        "fecha_pedido": "2026-03-25",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "El concentrado repite el mismo nombre y número",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::NOE CORTEZ ORTEGA::2026-10-09",
    "proyecto_nombre": "NOE CORTEZ ORTEGA — Góndola 36M3",
    "cliente_nombre": "NOE CORTEZ ORTEGA",
    "cliente_norm": "NOE CORTEZ ORTEGA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 56,
    "fecha_pedido": "2026-10-09",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 56,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "NOE CORTEZ ORTEGA # 1 (NOE CORTEZ)",
        "por_confirmar": false,
        "cliente_nombre": "NOE CORTEZ ORTEGA",
        "cliente_norm": "NOE CORTEZ ORTEGA",
        "modelo": "36M3",
        "fecha_pedido": "2026-10-09",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Suspensión, ejes y patines",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          },
          {
            "grupo": "principal",
            "orden": 8,
            "nombre_catalogo": "Escoreado y lavado",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-09",
            "nota": "Plan 19-nov: 09/11"
          },
          {
            "grupo": "principal",
            "orden": 10,
            "nombre_catalogo": "Pintura",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::JAIRO ROMERO::SIN_FECHA",
    "proyecto_nombre": "JAIRO ROMERO — Góndola 35M3 · POR CONFIRMAR",
    "cliente_nombre": "JAIRO ROMERO",
    "cliente_norm": "JAIRO ROMERO",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 57,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 57,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "JAIRO ROMERO # 1 (JAIRO #1)",
        "por_confirmar": false,
        "cliente_nombre": "JAIRO ROMERO",
        "cliente_norm": "JAIRO ROMERO",
        "modelo": "35M3",
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::FILEMON::2026-09-24",
    "proyecto_nombre": "FILEMON — Góndola 30M3",
    "cliente_nombre": "FILEMON",
    "cliente_norm": "FILEMON",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 59,
    "fecha_pedido": "2026-09-24",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 59,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "FILEMON # 1 (FILEMON)",
        "por_confirmar": false,
        "cliente_nombre": "FILEMON",
        "cliente_norm": "FILEMON",
        "modelo": "30M3",
        "fecha_pedido": "2026-09-24",
        "estado_inicial": "En Producción",
        "material_faltante": "3 Suspensión Hendrickson Alta, 2 Par de patines Holland.",
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Suspensión, ejes y patines",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          },
          {
            "grupo": "principal",
            "orden": 7,
            "nombre_catalogo": "Montado de tina",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-02",
            "nota": "Plan 19-nov: 02/11"
          },
          {
            "grupo": "tina",
            "orden": 9,
            "nombre_catalogo": "Ensamble de puerta y plafonera",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::BRAYCA::SIN_FECHA",
    "proyecto_nombre": "BRAYCA — 2 Góndolas + 1 Dolly · POR CONFIRMAR",
    "cliente_nombre": "BRAYCA",
    "cliente_norm": "BRAYCA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 60,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 60,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "BRAYCA # 1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "BRAYCA",
        "cliente_norm": "BRAYCA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "En producción pero no está en el plan: puede repetir a uno con apodo",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 61,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "BRAYCA # 2",
        "por_confirmar": false,
        "cliente_nombre": "BRAYCA",
        "cliente_norm": "BRAYCA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 82,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "BRAYCA",
        "por_confirmar": false,
        "cliente_nombre": "BRAYCA",
        "cliente_norm": "BRAYCA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::IRENE YANEZ MARQUEZ::SIN_FECHA",
    "proyecto_nombre": "IRENE YAÑEZ MARQUEZ — 6 Góndolas + 3 Dollys · POR CONFIRMAR",
    "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
    "cliente_norm": "IRENE YANEZ MARQUEZ",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 62,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 62,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 1 (SHOTES #1) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Se supone que es «SHOTES #1» del plan",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 63,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 2 (SHOTES #2) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Se supone que es «SHOTES #2» del plan",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 64,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 3",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 65,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 4",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 66,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 5",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 67,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 6",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 86,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 1",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 87,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 2",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 88,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "IRENE YAÑEZ MARQUEZ # 3",
        "por_confirmar": false,
        "cliente_nombre": "IRENE YAÑEZ MARQUEZ",
        "cliente_norm": "IRENE YANEZ MARQUEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ING. MIGUEL::SIN_FECHA",
    "proyecto_nombre": "ING. MIGUEL — 2 Góndolas · POR CONFIRMAR",
    "cliente_nombre": "ING. MIGUEL",
    "cliente_norm": "ING. MIGUEL",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 68,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 68,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "ING. MIGUEL # 1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "ING. MIGUEL",
        "cliente_norm": "ING. MIGUEL",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Sin estado",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 69,
        "linea": "gondola",
        "tipo_equipo": "03",
        "etiqueta": "ING. MIGUEL # 2 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "ING. MIGUEL",
        "cliente_norm": "ING. MIGUEL",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Sin estado",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::AGUSTIN ANDRADE LOZADA::2026-09-22",
    "proyecto_nombre": "AGUSTIN ANDRADE LOZADA — Dolly",
    "cliente_nombre": "AGUSTIN ANDRADE LOZADA",
    "cliente_norm": "AGUSTIN ANDRADE LOZADA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 70,
    "fecha_pedido": "2026-09-22",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 70,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "AGUSTIN ANDRADE LOZADA # 1 (Agustin Andrade)",
        "por_confirmar": false,
        "cliente_nombre": "AGUSTIN ANDRADE LOZADA",
        "cliente_norm": "AGUSTIN ANDRADE LOZADA",
        "modelo": null,
        "fecha_pedido": "2026-09-22",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 9,
            "nombre_catalogo": "Luz",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::JORGE GONZALEZ HERNANDEZ::2026-09-04",
    "proyecto_nombre": "JORGE GONZALEZ HERNANDEZ — Dolly",
    "cliente_nombre": "JORGE GONZALEZ HERNANDEZ",
    "cliente_norm": "JORGE GONZALEZ HERNANDEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 71,
    "fecha_pedido": "2026-09-04",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 71,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "JORGE GONZALEZ HERNANDEZ · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "JORGE GONZALEZ HERNANDEZ",
        "cliente_norm": "JORGE GONZALEZ HERNANDEZ",
        "modelo": null,
        "fecha_pedido": "2026-09-04",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "En producción pero no está en el plan: puede repetir a uno con apodo",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ZENON VARGAS LOPEZ::2026-04-03",
    "proyecto_nombre": "ZENON VARGAS LOPEZ — Dolly",
    "cliente_nombre": "ZENON VARGAS LOPEZ",
    "cliente_norm": "ZENON VARGAS LOPEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 72,
    "fecha_pedido": "2026-04-03",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 72,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "ZENON VARGAS LOPEZ (RIFA) (Zenon Vargas (Rifa))",
        "por_confirmar": false,
        "cliente_nombre": "ZENON VARGAS LOPEZ",
        "cliente_norm": "ZENON VARGAS LOPEZ",
        "modelo": null,
        "fecha_pedido": "2026-04-03",
        "estado_inicial": "En Producción",
        "material_faltante": "1 Base para la Quinta, 2 Ejes, 1 Porta loderas.",
        "por_que": null,
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Retráctil y ejes",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GABRIEL GONZALEZ / JOSUE GONZALEZ::2026-10-26",
    "proyecto_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ — Dolly",
    "cliente_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
    "cliente_norm": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 77,
    "fecha_pedido": "2026-10-26",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 77,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "por_confirmar": false,
        "cliente_nombre": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "cliente_norm": "GABRIEL GONZALEZ / JOSUE GONZALEZ",
        "modelo": null,
        "fecha_pedido": "2026-10-26",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ZOTO/ CUADEO DE USO::SIN_FECHA",
    "proyecto_nombre": "ZOTO/ CUADEO DE USO — Dolly · POR CONFIRMAR",
    "cliente_nombre": "ZOTO/ CUADEO DE USO",
    "cliente_norm": "ZOTO/ CUADEO DE USO",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 79,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 79,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "ZOTO/ CUADEO DE USO",
        "por_confirmar": false,
        "cliente_nombre": "ZOTO/ CUADEO DE USO",
        "cliente_norm": "ZOTO/ CUADEO DE USO",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::CARLOS CASTILLO HERNANDEZ::SIN_FECHA",
    "proyecto_nombre": "CARLOS CASTILLO HERNANDEZ — Dolly · POR CONFIRMAR",
    "cliente_nombre": "CARLOS CASTILLO HERNANDEZ",
    "cliente_norm": "CARLOS CASTILLO HERNANDEZ",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 80,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 80,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "CARLOS CASTILLO HERNANDEZ",
        "por_confirmar": false,
        "cliente_nombre": "CARLOS CASTILLO HERNANDEZ",
        "cliente_norm": "CARLOS CASTILLO HERNANDEZ",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GENARO GONZALEZ GUZMAN::SIN_FECHA",
    "proyecto_nombre": "GENARO GONZALEZ GUZMAN — Dolly · POR CONFIRMAR",
    "cliente_nombre": "GENARO GONZALEZ GUZMAN",
    "cliente_norm": "GENARO GONZALEZ GUZMAN",
    "cliente_de_sistema": true,
    "requiere_existir_en_bd": true,
    "renglon_ref_cliente": 83,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 83,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "GENARO GONZALEZ GUZMAN",
        "por_confirmar": false,
        "cliente_nombre": "GENARO GONZALEZ GUZMAN",
        "cliente_norm": "GENARO GONZALEZ GUZMAN",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ALFREDO SILVA::SIN_FECHA",
    "proyecto_nombre": "ALFREDO SILVA — Dolly · POR CONFIRMAR",
    "cliente_nombre": "ALFREDO SILVA",
    "cliente_norm": "ALFREDO SILVA",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 85,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 85,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "ALFREDO SILVA",
        "por_confirmar": false,
        "cliente_nombre": "ALFREDO SILVA",
        "cliente_norm": "ALFREDO SILVA",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": null,
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::89",
    "proyecto_nombre": "Dolly Amarillo · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 89,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 89,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "Dolly Amarillo · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::90",
    "proyecto_nombre": "Dolly Susp. Alta Rojo · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 90,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 90,
        "linea": "dolly",
        "tipo_equipo": "02",
        "etiqueta": "Dolly Susp. Alta Rojo · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "Portaloderas y lanza",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::GENARO ZAMORA EPIGMENIO::2026-01-01",
    "proyecto_nombre": "GENARO ZAMORA EPIGMENIO — 2 Tráilas",
    "cliente_nombre": "GENARO ZAMORA EPIGMENIO",
    "cliente_norm": "GENARO ZAMORA EPIGMENIO",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 91,
    "fecha_pedido": "2026-01-01",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 91,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "GENARO ZAMORA EPIGMENIO #1 (Genaro Zamora (Volteo) #1) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "GENARO ZAMORA EPIGMENIO",
        "cliente_norm": "GENARO ZAMORA EPIGMENIO",
        "modelo": "6 TONELADAS",
        "fecha_pedido": "2026-01-01",
        "estado_inicial": "Pendiente",
        "material_faltante": "NIP",
        "por_que": "Se supone que es «Genaro Zamora (Volteo) #1» del plan",
        "fases": [],
        "fases_no_empatadas": []
      },
      {
        "renglon": 92,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "GENARO ZAMORA EPIGMENIO #2 (Genaro Zamora (Volteo) #2) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "GENARO ZAMORA EPIGMENIO",
        "cliente_norm": "GENARO ZAMORA EPIGMENIO",
        "modelo": "6 TONELADAS",
        "fecha_pedido": "2026-01-01",
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Se supone que es «Genaro Zamora (Volteo) #2» del plan",
        "fases": [
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Ensamble de ejes",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::93",
    "proyecto_nombre": "Traila A-05 Azul Marino de 3 Ton. · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 93,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 93,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-05 Azul Marino de 3 Ton. · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::94",
    "proyecto_nombre": "Traila A-04 Rojo de 1 Eje · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 94,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 94,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-04 Rojo de 1 Eje · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::95",
    "proyecto_nombre": "Traila A-03 Azul Marino de 3 Ton. · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 95,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 95,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-03 Azul Marino de 3 Ton. · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::96",
    "proyecto_nombre": "Traila A-02 Cian de 6 Ton. · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 96,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 96,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-02 Cian de 6 Ton. · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Inventario propio (supuesto)",
        "fases": [
          {
            "grupo": "principal",
            "orden": 3,
            "nombre_catalogo": "Ensamble de ejes",
            "estado": "incompleta",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: incompleto"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::97",
    "proyecto_nombre": "Traila A-01 Rojo de 3 Ton. · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 97,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 97,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-01 Rojo de 3 Ton. · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": "NIP",
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::98",
    "proyecto_nombre": "Traila para caballos Rojo · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 98,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 98,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila para caballos Rojo · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": "NIP",
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "INV_EQ::99",
    "proyecto_nombre": "Traila A-06 Carro de comida 1,5 Ton. · POR CONFIRMAR",
    "cliente_nombre": null,
    "cliente_norm": null,
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 99,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 99,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "Traila A-06 Carro de comida 1,5 Ton. · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": null,
        "cliente_norm": null,
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Inventario propio (supuesto)",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::JUAN CARLOS TEOYOTL::SIN_FECHA",
    "proyecto_nombre": "JUAN CARLOS TEOYOTL — Tráila · POR CONFIRMAR",
    "cliente_nombre": "JUAN CARLOS TEOYOTL",
    "cliente_norm": "JUAN CARLOS TEOYOTL",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 100,
    "fecha_pedido": null,
    "proyecto_por_confirmar": true,
    "equipos": [
      {
        "renglon": 100,
        "linea": "traila",
        "tipo_equipo": "09",
        "etiqueta": "JUAN CARLOS TEOYOTL (Carroceria) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "JUAN CARLOS TEOYOTL",
        "cliente_norm": "JUAN CARLOS TEOYOTL",
        "modelo": null,
        "fecha_pedido": null,
        "estado_inicial": "En Producción",
        "material_faltante": null,
        "por_que": "Solo está en el plan; falta saber de quién es",
        "fases": [
          {
            "grupo": "principal",
            "orden": 1,
            "nombre_catalogo": "Armado de cuadro",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-11",
            "nota": "Plan 19-nov: 11/11"
          },
          {
            "grupo": "principal",
            "orden": 2,
            "nombre_catalogo": "Ensamble de travesaños",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          },
          {
            "grupo": "principal",
            "orden": 4,
            "nombre_catalogo": "Ensamble de pasamanos",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-13",
            "nota": "Plan 19-nov: 13/11"
          },
          {
            "grupo": "principal",
            "orden": 7,
            "nombre_catalogo": "Acabados",
            "estado": "en_proceso",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: proceso"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::CINTHYA RAMIREZ HERNANDEZ::2026-07-22",
    "proyecto_nombre": "CINTHYA RAMIREZ HERNANDEZ — Jaula 45FT 3EJES",
    "cliente_nombre": "CINTHYA RAMIREZ HERNANDEZ",
    "cliente_norm": "CINTHYA RAMIREZ HERNANDEZ",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 101,
    "fecha_pedido": "2026-07-22",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 101,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JAULA · CINTHYA RAMIREZ HERNANDEZ # 1 · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "CINTHYA RAMIREZ HERNANDEZ",
        "cliente_norm": "CINTHYA RAMIREZ HERNANDEZ",
        "modelo": "45FT 3EJES",
        "fecha_pedido": "2026-07-22",
        "estado_inicial": "Pendiente",
        "material_faltante": null,
        "por_que": "Jaula: se registra en la línea de plataforma",
        "fases": [],
        "fases_no_empatadas": []
      }
    ]
  },
  {
    "proyecto_clave": "CLI::ISMAEL VARGAS::2026-06-17",
    "proyecto_nombre": "ISMAEL VARGAS — Jaula 45FT 3EJES",
    "cliente_nombre": "ISMAEL VARGAS",
    "cliente_norm": "ISMAEL VARGAS",
    "cliente_de_sistema": false,
    "requiere_existir_en_bd": false,
    "renglon_ref_cliente": 102,
    "fecha_pedido": "2026-06-17",
    "proyecto_por_confirmar": false,
    "equipos": [
      {
        "renglon": 102,
        "linea": "plataforma",
        "tipo_equipo": "01",
        "etiqueta": "JAULA · ISMAEL VARGAS # 1 (Ismael Vargas (Jaula)) · POR CONFIRMAR",
        "por_confirmar": true,
        "cliente_nombre": "ISMAEL VARGAS",
        "cliente_norm": "ISMAEL VARGAS",
        "modelo": "45FT 3EJES",
        "fecha_pedido": "2026-06-17",
        "estado_inicial": "En Producción",
        "material_faltante": "1 Perno rey Holland 3/8\", 3 Suspenciones Fleet Master.",
        "por_que": "Jaula: se registra en la línea de plataforma",
        "fases": [
          {
            "grupo": "principal",
            "orden": 5,
            "nombre_catalogo": "Perchas",
            "estado": "terminada",
            "fecha_propuesta": "2026-11-12",
            "nota": "Plan 19-nov: 12/11"
          },
          {
            "grupo": "principal",
            "orden": 6,
            "nombre_catalogo": "Acabado y extras",
            "estado": "pausada",
            "fecha_propuesta": null,
            "nota": "Plan 19-nov: pausa"
          }
        ],
        "fases_no_empatadas": []
      }
    ]
  }
]
$json_lote$::jsonb;
  v_grupo JSONB;
  v_item JSONB;
  v_fase_item JSONB;
  v_proy_clave TEXT;
  v_proy_nombre TEXT;
  v_proy_fecha DATE;
  v_proy_folio TEXT;
  v_proyecto_id UUID;
  v_renglon INT;
  v_linea_clave TEXT;
  v_linea_id UUID;
  v_tipo_equipo TEXT;
  v_cliente_nombre TEXT;
  v_cliente_norm TEXT;
  v_cliente_id TEXT;
  v_cliente_creado BOOLEAN;
  v_nom_cli TEXT;
  v_palabras TEXT[];
  v_iniciales TEXT;
  v_seq BIGINT;
  v_mes TEXT;
  v_anio TEXT;
  v_nomenclatura TEXT;
  v_orden_id UUID;
  v_fase_id UUID;
  v_fases_aplicadas INT;
  v_estado_actual TEXT;
  v_proyectos_creados INT := 0;
  v_proyectos_reutilizados INT := 0;
  v_insertados INT := 0;
  v_omitidos INT := 0;
  v_clientes_creados INT := 0;
  v_clientes_creados_set TEXT[] := ARRAY[]::TEXT[];
BEGIN
  -- 0. Verificar organización existente
  IF NOT EXISTS (SELECT 1 FROM public.organizaciones WHERE id = v_org) THEN
    RAISE EXCEPTION 'La organización objetivo % no existe.', v_org;
  END IF;

  -- 1. Asegurar líneas y fases del tablero (idempotente, igual que crearOrdenManualMotor)
  IF (SELECT COUNT(*) FROM public.lineas_producto WHERE organizacion_id = v_org) < 4 THEN
    PERFORM public.sembrar_tablero_produccion(v_org);
  END IF;

  v_mes := to_char(timezone('America/Mexico_City', now()), 'MM');
  v_anio := to_char(timezone('America/Mexico_City', now()), 'YY');

  FOR v_grupo IN SELECT value FROM jsonb_array_elements(v_payload)
  LOOP
    v_proy_clave := v_grupo->>'proyecto_clave';
    v_proy_nombre := v_grupo->>'proyecto_nombre';
    v_proy_fecha := CASE
      WHEN NULLIF(trim(coalesce(v_grupo->>'fecha_pedido', '')), '') IS NOT NULL
      THEN (v_grupo->>'fecha_pedido')::date
      ELSE NULL
    END;

    -- Resolver cliente del grupo por nombre normalizado (nunca modifica ni fusiona existentes)
    v_cliente_nombre := NULLIF(trim(coalesce(v_grupo->>'cliente_nombre', '')), '');
    v_cliente_norm := NULLIF(trim(coalesce(v_grupo->>'cliente_norm', '')), '');
    v_cliente_id := NULL;
    v_cliente_creado := FALSE;

    IF v_cliente_norm IS NOT NULL THEN
      SELECT id INTO v_cliente_id
      FROM public.clientes
      WHERE organizacion_id = v_org
        AND regexp_replace(upper(translate(trim(coalesce(nombre_razon_social, '')), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNAEIOUUN')), '\s+', ' ', 'g') = v_cliente_norm
      ORDER BY created_at ASC, id ASC
      LIMIT 1;

      IF v_cliente_id IS NULL THEN
        IF coalesce((v_grupo->>'requiere_existir_en_bd')::boolean, FALSE) THEN
          RAISE EXCEPTION 'Cliente en sistema no encontrado en la base (renglón #%): "%". No se cargó nada.',
            coalesce(v_grupo->>'renglon_ref_cliente', '?'), v_cliente_nombre;
        END IF;
        INSERT INTO public.clientes (organizacion_id, nombre_razon_social)
        VALUES (v_org, v_cliente_nombre)
        RETURNING id INTO v_cliente_id;
        v_cliente_creado := TRUE;
        v_clientes_creados := v_clientes_creados + 1;
        v_clientes_creados_set := array_append(v_clientes_creados_set, v_cliente_id::text);
      ELSIF v_cliente_id::text = ANY(v_clientes_creados_set) THEN
        v_cliente_creado := TRUE;
      END IF;
    END IF;

    -- Idempotencia y reanudación del proyecto del grupo:
    -- 1) Buscar por evento 'creado' del lote + proyecto_clave
    v_proyecto_id := NULL;
    SELECT pe.proyecto_id INTO v_proyecto_id
    FROM public.proyecto_eventos pe
    JOIN public.proyectos_pedido pp ON pp.id = pe.proyecto_id AND pp.organizacion_id = v_org
    WHERE pe.organizacion_id = v_org
      AND pe.evento = 'creado'
      AND pe.detalle->>'lote' = v_lote
      AND pe.detalle->>'proyecto_clave' = v_proy_clave
    ORDER BY pe.creado_el ASC
    LIMIT 1;

    -- 2) Respaldo: buscar por ordenes_trabajo ya cargadas con ese lote + proyecto_clave
    IF v_proyecto_id IS NULL THEN
      SELECT ot.proyecto_id INTO v_proyecto_id
      FROM public.ordenes_trabajo ot
      WHERE ot.organizacion_id = v_org
        AND ot.caracteristicas->'carga_inicial'->>'lote' = v_lote
        AND ot.caracteristicas->'carga_inicial'->>'proyecto_clave' = v_proy_clave
      ORDER BY ot.created_at ASC
      LIMIT 1;
    END IF;

    IF v_proyecto_id IS NULL THEN
      SELECT public.siguiente_folio_proyecto(v_org) INTO v_proy_folio;
      INSERT INTO public.proyectos_pedido (
        organizacion_id,
        folio,
        nombre,
        cliente_id,
        fecha_pedido,
        estado,
        origen
      ) VALUES (
        v_org,
        v_proy_folio,
        v_proy_nombre,
        v_cliente_id,
        v_proy_fecha,
        'activo',
        'carga_inicial'
      )
      RETURNING id INTO v_proyecto_id;

      INSERT INTO public.proyecto_eventos (
        organizacion_id,
        proyecto_id,
        evento,
        detalle
      ) VALUES (
        v_org,
        v_proyecto_id,
        'creado',
        jsonb_build_object(
          'lote', v_lote,
          'proyecto_clave', v_proy_clave,
          'origen', 'carga_inicial'
        )
      );

      v_proyectos_creados := v_proyectos_creados + 1;
    ELSE
      v_proyectos_reutilizados := v_proyectos_reutilizados + 1;
    END IF;

    -- Insertar las órdenes del grupo con proyecto_id ya puesto (el trigger NO creará otro proyecto)
    FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(v_grupo->'equipos', '[]'::jsonb))
    LOOP
      v_renglon := (v_item->>'renglon')::int;

      IF EXISTS (
        SELECT 1
        FROM public.ordenes_trabajo
        WHERE organizacion_id = v_org
          AND caracteristicas->'carga_inicial'->>'lote' = v_lote
          AND (caracteristicas->'carga_inicial'->>'renglon')::int = v_renglon
      ) THEN
        v_omitidos := v_omitidos + 1;
        CONTINUE;
      END IF;

      v_linea_clave := v_item->>'linea';
      v_tipo_equipo := v_item->>'tipo_equipo';

      SELECT id INTO v_linea_id
      FROM public.lineas_producto
      WHERE organizacion_id = v_org AND clave = v_linea_clave
      LIMIT 1;

      IF v_linea_id IS NULL THEN
        RAISE EXCEPTION 'Línea de producción "%" no encontrada para la organización %', v_linea_clave, v_org;
      END IF;

      -- Iniciales idénticas a crearOrdenManualMotor
      v_iniciales := 'INV';
      IF v_cliente_id IS NOT NULL THEN
        SELECT COALESCE(NULLIF(nombre_razon_social, ''), NULLIF(nombre_contacto, ''), '')
        INTO v_nom_cli
        FROM public.clientes
        WHERE id = v_cliente_id AND organizacion_id = v_org;

        SELECT array_agg(p)
        INTO v_palabras
        FROM unnest(string_to_array(coalesce(v_nom_cli, ''), ' ')) AS p
        WHERE p <> '';

        IF coalesce(array_length(v_palabras, 1), 0) >= 2 THEN
          v_iniciales := COALESCE(
            NULLIF(
              upper(
                substr(v_palabras[1], 1, 1) ||
                substr(v_palabras[2], 1, 1) ||
                coalesce(substr(v_palabras[3], 1, 1), '')
              ),
              ''
            ),
            'CLI'
          );
        ELSE
          v_iniciales := COALESCE(NULLIF(upper(substr(coalesce(v_nom_cli, ''), 1, 3)), ''), 'CLI');
        END IF;
      END IF;

      SELECT public.obtener_siguiente_produccion() INTO v_seq;
      v_nomenclatura := v_seq::text || '-' || v_iniciales || v_tipo_equipo || v_mes || v_anio || '-1';

      INSERT INTO public.ordenes_trabajo (
        organizacion_id,
        proyecto_id,
        cotizacion_id,
        cliente_id,
        etiqueta,
        origen,
        linea_producto_id,
        tipo_equipo,
        modelo,
        nomenclatura_id,
        fecha_compromiso,
        fecha_pedido,
        material_faltante,
        caracteristicas,
        estado,
        estado_kanban,
        fase_actual_id
      ) VALUES (
        v_org,
        v_proyecto_id,
        NULL,
        v_cliente_id,
        v_item->>'etiqueta',
        'manual',
        v_linea_id,
        v_tipo_equipo,
        NULLIF(trim(coalesce(v_item->>'modelo', '')), ''),
        v_nomenclatura,
        NULL,
        CASE
          WHEN NULLIF(trim(coalesce(v_item->>'fecha_pedido', '')), '') IS NOT NULL
          THEN (v_item->>'fecha_pedido')::date
          ELSE NULL
        END,
        NULLIF(trim(coalesce(v_item->>'material_faltante', '')), ''),
        jsonb_build_object(
          'carga_inicial',
          jsonb_strip_nulls(
            jsonb_build_object(
              'lote', v_lote,
              'renglon', v_renglon,
              'proyecto_clave', v_proy_clave,
              'marca', CASE WHEN (v_item->>'por_confirmar')::boolean THEN 'POR CONFIRMAR' ELSE NULL END,
              'por_que', NULLIF(trim(coalesce(v_item->>'por_que', '')), ''),
              'cliente_creado_en_lote', v_cliente_creado,
              'fases_no_empatadas', CASE
                WHEN jsonb_array_length(coalesce(v_item->'fases_no_empatadas', '[]'::jsonb)) > 0
                THEN v_item->'fases_no_empatadas'
                ELSE NULL
              END
            )
          )
        ),
        'Pendiente',
        'pendiente',
        NULL
      )
      RETURNING id INTO v_orden_id;

      PERFORM public.crear_fases_orden(v_org, v_orden_id);

      v_fases_aplicadas := 0;
      FOR v_fase_item IN SELECT value FROM jsonb_array_elements(coalesce(v_item->'fases', '[]'::jsonb))
      LOOP
        SELECT id INTO v_fase_id
        FROM public.fases_produccion
        WHERE organizacion_id = v_org
          AND linea_producto_id = v_linea_id
          AND grupo = (v_fase_item->>'grupo')
          AND orden = (v_fase_item->>'orden')::int
        LIMIT 1;

        IF v_fase_id IS NULL THEN
          RAISE EXCEPTION 'Fase no encontrada en fases_produccion: linea=% grupo=% orden=%',
            v_linea_clave, v_fase_item->>'grupo', v_fase_item->>'orden';
        END IF;

        PERFORM public.actualizar_fase_orden(
          v_org,
          v_orden_id,
          v_fase_id,
          v_fase_item->>'estado',
          CASE
            WHEN NULLIF(trim(coalesce(v_fase_item->>'fecha_propuesta', '')), '') IS NOT NULL
            THEN (v_fase_item->>'fecha_propuesta')::date
            ELSE NULL
          END,
          v_fase_item->>'nota',
          NULL
        );
        v_fases_aplicadas := v_fases_aplicadas + 1;
      END LOOP;

      IF (v_item->>'estado_inicial') = 'En Producción' THEN
        SELECT estado INTO v_estado_actual FROM public.ordenes_trabajo WHERE id = v_orden_id;
        IF v_estado_actual = 'Pendiente' THEN
          UPDATE public.ordenes_trabajo
          SET estado = 'En Producción',
              estado_kanban = 'en_proceso'
          WHERE id = v_orden_id;
        END IF;
      END IF;

      v_insertados := v_insertados + 1;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Carga lote % completada: % proyectos creados (% reutilizados), % equipos insertados (% omitidos), % clientes nuevos.',
    v_lote, v_proyectos_creados, v_proyectos_reutilizados, v_insertados, v_omitidos, v_clientes_creados;
END $carga$;

COMMIT;
