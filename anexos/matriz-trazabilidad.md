# Matriz de trazabilidad: requerimiento → niveles de prueba

Generada por `backend/quality/traceability.py --write` a partir de las etiquetas de las pruebas (no se edita a mano).
Cada celda es la cantidad de pruebas etiquetadas con el requerimiento en ese nivel: U unitario, I integración,
H humo, R regresión (etiquetada con un defecto) y E E2E. Sin la consola de plataforma.

| Requerimiento | U | I | H | R | E | Niveles |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| RF01 Acceso y roles | 104 | 116 | 3 | 40 | 34 | 5 |
| RF02 Aislamiento entre corredoras | 8 | 69 | — | 7 | 8 | 4 |
| RF03 Personas | 46 | 26 | — | 11 | 4 | 4 |
| RF04 Propiedades y gastos | 38 | 50 | 2 | 6 | 17 | 5 |
| RF05 Contratos | 63 | 73 | 3 | 23 | 10 | 5 |
| RF06 UF | 22 | 45 | 2 | 11 | 2 | 5 |
| RF07 Registro de pagos y conciliación por cartola | 49 | 57 | 2 | 8 | 10 | 5 |
| RF09 Scoring de morosidad | 43 | 23 | 2 | 32 | 10 | 5 |
| RF11 Auditoría (historial y protección) | — | 12 | — | 11 | 1 | 3 |
| RF12 Alertas (pendientes) | 10 | 21 | — | 8 | 2 | 4 |
| RF13 Resumen (dashboard) | 39 | 19 | 3 | 6 | 4 | 5 |
| RNF02 Seguridad | — | 23 | 2 | 6 | — | 3 |
| RNF03 Rendimiento (carga) | 4 | 1 | 2 | — | — | 3 |
| RNF04 Latencia del modelo | 9 | — | — | 5 | — | 2 |
| RNF05 Métricas del modelo | 5 | — | — | 5 | — | 2 |
| RNF06 UF de respaldo | — | 9 | — | 9 | — | 2 |
| RNF07 Accesibilidad y móvil | 48 | — | — | 3 | 9 | 3 |

Otras etiquetas (no son requerimientos implementados del anexo B): RF10.

Criterio (sección 9): cada RF implementado tiene pruebas en al menos 2 niveles.
