# Modelo de negocio de Nua

> Versión del 2026-11-13. Supuestos de cambio: **UF = $41.300** (valor SII de la primera quincena de noviembre de 2026, redondeado) y **US$1 = $970** (dólar observado del 6 de noviembre). Los montos van **netos de IVA** salvo que se diga otra cosa.
>
> Los precios cloud son los on-demand de Google Cloud en Santiago (`southamerica-west1`) que publican gcloud-compute.com y bytebase.com (actualizados al 9 de noviembre de 2026). Las cifras marcadas con "~" son estimaciones. Hay que confirmarlas en la calculadora oficial de Google Cloud antes de comprometer un presupuesto.
>
> La proyección se reproduce con `node anexos/modelo-negocio-proyeccion.mjs`. Memoria, CPU, tamaño de la base y del frontend se midieron el 2026-11-13 (secciones 5.1 y 5.2).

## 1. Resumen

- **Qué se vende:** una suscripción mensual en UF por corredora (SaaS B2B). Hay cinco planes: dos para persona natural y tres para persona jurídica. Van de **0,6 a 4,2 UF + IVA al mes** ($24.780 a $173.460).
- **Infraestructura:**

  | Etapa | Corredoras | Costo al mes |
  | :--- | :--- | :--- |
  | Mínima (piloto y lanzamiento) | hasta 25 | **US$49** (1,2 UF) |
  | Suficiente (producción) | hasta 150 | **US$171** (4,0 UF) |
  | Escala | hasta 500 | **US$525** (12,3 UF) |

  Por corredora, la infraestructura cuesta entre 0,02 y 0,15 UF al mes, es decir, entre el 2% y el 10% del ingreso medio.
- **Lo medido:** un worker de gunicorn usa ~200 MB, y tres cuartos de eso son las librerías del scoring. Una petición cuesta 31 ms de CPU (app más base). Una corredora de 150 propiedades suma 2,2 MB al año a la base. Con conexiones persistentes a PostgreSQL, el costo baja a 15 ms y la misma máquina atiende el doble.
- **Escenario base:** 29 corredoras al cierre del año 1, 74 al cierre del año 2 y 133 al cierre del año 3.
  - El ingreso mensual recurrente (MRR) del año 3 llega a **204 UF** ($8,4 millones).
  - Con el sueldo del fundador, el punto de equilibrio está en **34 corredoras** (mes 14).
- **Riesgo principal:** en cobranza, Nua todavía está detrás de su competidor directo (NUVO tiene pago con Webpay, portales y liquidaciones). Por eso el precio de lanzamiento es igual o menor que el de NUVO, y el diferenciador es el **scoring de morosidad**.

## 2. Mercado

### 2.1 Segmento

El cliente son las corredoras PYME que administran arriendos, de dos tipos:

- **Persona natural:** corredor independiente, con 10 a 100 propiedades y un solo usuario.
- **Persona jurídica pequeña:** de 2 a 20 corredores y de 50 a 600 propiedades. Necesita roles y saber qué corredor está a cargo de cada propiedad.

### 2.2 Tamaño

| Dato | Valor | Fuente |
| :--- | :--- | :--- |
| Hogares que arriendan | 27% de los hogares, más de 1,7 millones | CASEN 2024 (UC, Inciti) |
| Entidades con giro de corretaje | más de 30.000 | SII 2020, citado por Emol |
| Corredores activos | entre 5.000 y 7.000 según la industria; RE/MAX habla de 15.000 | Emol 2025, RE/MAX |
| Registro obligatorio | no existe; cualquiera inicia actividades con el giro | Popestate 2026 |

Con esos datos se estima el mercado. Los porcentajes son supuestos de este documento:

- **Mercado total (TAM):** unas 6.000 corredoras activas × 1,53 UF × 12 meses ≈ **110.000 UF al año** ($4.500 millones).
- **Mercado alcanzable (SAM):** el 40% de ellas (las que administran arriendos en la RM, Valparaíso y Biobío), unas 2.400 corredoras ≈ **44.000 UF al año**.
- **Meta a tres años (SOM, escenario base):** 133 corredoras, el 5,5% del mercado alcanzable, con un ingreso recurrente anualizado de **2.440 UF**.

### 2.3 Competencia (precios publicados en noviembre de 2026)

| Producto | Cobro | Precio (+ IVA) | Qué incluye |
| :--- | :--- | :--- | :--- |
| **NUVO** | plan mensual en UF; 20% menos si se paga anual | Core 0,8 UF (30 prop., 2 usuarios) · Plus 1,7 UF (100 prop., 4 usuarios) · Elite 2,5 UF (250 prop., 6 usuarios) · Enterprise a convenir | Webpay, recordatorios, reajustes, portal del propietario y del arrendatario, liquidaciones en PDF. La firma electrónica se cobra aparte. No cobra implementación. |
| **RentManager** | plan anual en UF | 15 UF al año (hasta 50 prop.) · 25 UF (hasta 100) · 35 UF (hasta 200) · 45 UF (hasta 300) | Cobranza, liquidaciones y reajustes. Implementación de 3 UF + IVA. |
| **SimpleRent** | por propiedad activa | $1.500 por propiedad al mes, con un mínimo de 5; desde 100 propiedades, a convenir | Recibos, recordatorios, comprobante que sube el arrendatario, liquidaciones y portales |
| **Iorgos Realtor Manager** | por propiedad | menos de $2.000 por propiedad, más 0,04 UF por liquidación | Cobro, reajustes y liquidaciones por correo; no recibe pagos con tarjeta |
| **Leasity, Convecta** | licencias corporativas | no publican precio | Plataformas para empresas grandes |
| **Excel** | gratis | — | El competidor real de la mayoría |

Lo que distingue a Nua:

- Evalúa el riesgo de morosidad del postulante con aprendizaje automático. Ningún competidor lo ofrece.
- Tiene roles y visibilidad por corredor a cargo.
- Lleva la UF y el RUT de forma auditable, con historial de cambios.

Lo que le falta frente a NUVO y SimpleRent: cobro en línea, portales, liquidaciones, recordatorios por correo (requieren Celery), contratos en PDF y conciliación bancaria.

## 3. Lienzo del modelo de negocio

| Bloque | Nua |
| :--- | :--- |
| Segmentos | Corredoras PYME de arriendos: persona natural y persona jurídica pequeña |
| Propuesta de valor | Un solo libro de arriendos: contratos, cuotas, gastos y avisos de atraso, con la UF al día. Además, una evaluación de riesgo del postulante antes de firmar. El precio es para PYME, sin costo de implementación. |
| Canales | Demos en línea, LinkedIn y Google Ads (búsquedas tipo "software arriendos"), gremios (COPROCH, ACOP), referidos de las corredoras piloto |
| Relación | Autoservicio con 30 días de prueba, acompañamiento en la migración desde Excel y soporte por correo y WhatsApp |
| Fuentes de ingreso | Suscripción mensual o anual en UF, servicios adicionales y migración asistida (sección 8) |
| Recursos clave | La plataforma (Django y React), el modelo de riesgo, la infraestructura en Santiago y el conocimiento del corretaje chileno |
| Actividades clave | Desarrollo, soporte, venta consultiva, operación y respaldos, cumplimiento de la Ley 21.719 |
| Socios clave | Google Cloud, una pasarela de pago (Flow o Webpay), mindicador.cl o la API de la CMF para la UF, un contador y un abogado |
| Estructura de costos | Sueldos, marketing e infraestructura cloud (secciones 5 y 6) |

## 4. Planes propuestos

### 4.1 Tabla de planes

| Plan | Tipo | Propiedades | Usuarios | Almacenamiento | Riesgo | Mensual (+ IVA) | Mensual en pesos | Con IVA | Anual (10 meses) |
| :--- | :--- | ---: | ---: | ---: | :---: | ---: | ---: | ---: | ---: |
| Independiente | natural | 30 | 1 | 2 GB | — | **0,6 UF** | $24.780 | $29.488 | 6 UF ($247.800) |
| Independiente Plus | natural | 100 | 1 | 5 GB | ✓ | **1,2 UF** | $49.560 | $58.976 | 12 UF ($495.600) |
| Corredora | jurídica | 100 | 4 | 10 GB | ✓ | **1,6 UF** | $66.080 | $78.635 | 16 UF ($660.800) |
| Corredora Pro | jurídica | 250 | 8 | 25 GB | ✓ | **2,4 UF** | $99.120 | $117.953 | 24 UF ($991.200) |
| Corredora Empresa | jurídica | 600 | 20 | 60 GB | ✓ | **4,2 UF** | $173.460 | $206.417 | 42 UF ($1.734.600) |
| A convenir | jurídica | más de 600 | a convenir | a convenir | ✓ | desde 6 UF | desde $247.800 | — | — |
| Piloto UAT (no se ofrece) | jurídica | 100 | 5 | 5 GB | ✓ | 0 UF | — | — | — |

Los montos en pesos usan la UF de $41.300. En la factura se convierte con la UF del día de emisión.

### 4.2 Reglas comerciales

- **Precio en UF + IVA**, con factura electrónica mensual y cobro mes anticipado, por transferencia o con tarjeta (Flow o Webpay).
- **Pago anual:** se pagan 10 meses por 12 (16,7% de descuento). Mejora la caja y baja el churn.
- **Prueba gratis de 30 días.** Ya existe en el código: estado `trial`, y una prueba vencida queda en solo lectura.
- **Socios fundadores:** las corredoras del UAT y las primeras 20 tienen un 25% de descuento durante 12 meses. Compensa las funciones de cobranza que aún faltan y premia el feedback temprano.
- **Sin costo de implementación.** La importación desde Excel es autoservicio. La migración asistida cuesta 2 UF, una sola vez, y es gratis con el pago anual.
- **Límite alcanzado:** no se borra nada, solo se impide crear más (ya implementado: código `plan_limit`). La corredora puede archivar propiedades, subir de plan o comprar un adicional.

### 4.3 Por qué estos precios

Precio mensual (UF + IVA) para el mismo tamaño de cartera:

| Cartera | Nua | NUVO | RentManager (anual ÷ 12) | SimpleRent |
| :--- | :--- | :--- | :--- | :--- |
| 30 propiedades | 0,6 (natural) · 1,6 (jurídica, 4 usuarios) | 0,8 | 1,25 | ≈ 1,09 ($45.000) |
| 100 propiedades | 1,2 (natural) · 1,6 (jurídica) | 1,7 | 2,08 | ≈ 3,63 ($150.000) |
| 250 propiedades | 2,4 | 2,5 | 3,75 | a convenir (lista ≈ 9,1) |

Las decisiones detrás de la tabla:

- **Nunca más caro que NUVO.** NUVO tiene más funciones de cobranza, y el riesgo y los roles de Nua compensan, pero solo si el precio no es mayor. Cuando lleguen el cobro en línea, las liquidaciones y el portal (Proyecto de Título), se puede subir el precio de lista entre un 15% y un 20%. Las corredoras que ya están conservan su precio.
- **El riesgo es la razón para subir de plan** desde Independiente. Su costo marginal es casi nulo: la inferencia toma unos 2 ms y el modelo pesa 416 kB. El límite es comercial, no técnico.
- **Más usuarios que la competencia** en los planes de persona jurídica: 4, 8 y 20, contra 4, 6 y 8 de NUVO. Los roles y el corredor a cargo son el valor de esos planes.
- **Por propiedad, a plena capacidad,** los planes cuestan entre $290 y $830. SimpleRent cobra $1.500 e Iorgos casi $2.000.

### 4.4 Cambios en `backend/organizations/initial_plans.py`

Los precios actuales del archivo vienen del mockup y son ficticios.

| Plan | Hoy | Propuesta |
| :--- | :--- | :--- |
| `independiente` | 0,80 UF · 25 prop. · 2 GB | 0,60 UF · 30 prop. · 2 GB |
| `independiente-plus` | 1,40 UF · 80 prop. · 5 GB | 1,20 UF · 100 prop. · 5 GB |
| `corredora` | 2,50 UF · 150 prop. · 6 usuarios · 10 GB | 1,60 UF · 100 prop. · 4 usuarios · 10 GB |
| `corredora-pro` | 4,50 UF · 400 prop. · 15 usuarios · 25 GB | 2,40 UF · 250 prop. · 8 usuarios · 25 GB |
| `corredora-empresa` (nuevo) | — | 4,20 UF · 600 prop. · 20 usuarios · 60 GB |
| `piloto` | 0 UF · 100 prop. · 5 usuarios · 5 GB | sin cambio |

Hay dos formas de aplicarlo:

- **En una base existente:** desde el admin de Django. `INITIAL_PLANS` solo lo leen la migración 0005 y `seed_core_data.py`.
- **En el código:** con una migración de datos.

## 5. Infraestructura cloud

### 5.1 Qué necesita la aplicación (medido)

En producción corren nginx (SPA, `/media/` y `/static/`), gunicorn con 3 workers sync (Django 6 y DRF) y PostgreSQL 16 (`docker-compose.prod.yml`). No hay Celery ni Redis.

| Recurso | Medición | Efecto en el dimensionamiento |
| :--- | :--- | :--- |
| Memoria por worker | 172 a 186 MB RSS al arrancar y ~202 MB después de la carga (153 MB PSS, 140 MB propios). El master usa 28 MB. | 3 workers y el master: **635 MB RSS** (478 MB PSS) |
| De qué se compone un worker | Python 13 MB, pandas y numpy 55 MB, scikit-learn y LightGBM 77 MB, el modelo 3 MB, Django y la app 27 MB | Las librerías del scoring son ~77% de la memoria de cada worker |
| PostgreSQL | 51 a 63 MB el contenedor con la base de prueba, bajo carga | En producción: `shared_buffers` (25% de la RAM) más ~5 a 10 MB por conexión |
| CPU por petición, en una sesión típica | **Código actual:** app 12,6 ms y PostgreSQL 18,5 ms, total 31 ms. **Con conexiones persistentes:** app 10 ms y PostgreSQL 4,7 ms, total 14,7 ms. | Más de la mitad de la CPU de la base se va en abrir una conexión nueva en cada petición, con autenticación SCRAM-SHA-256 |
| Latencia con un usuario | p50 21 ms y p95 55 ms. Con conexiones persistentes, p50 9 ms. | El Resumen es lo más pesado: 55 ms y 22 consultas. Las demás pantallas hacen de 3 a 8 consultas. |
| Rendimiento con app y base en las mismas 2 CPU | **60 peticiones por segundo** con el código actual y **131** con conexiones persistentes | Capacidad por etapa en la sección 5.5 |
| Scoring | 3,2 ms por predicción (6,3 ms de CPU) | Sin GPU; el costo marginal es casi nulo |
| Base de datos | **2,15 MB** por corredora de 150 propiedades con un año de operación, historial incluido (≈ 14 kB por propiedad al año) | 500 corredoras durante 3 años ≈ 3,2 GB. El disco mínimo de Cloud SQL (10 GB) alcanza. |
| Archivos | No se midió con datos reales. El código guarda las fotos tal como se suben: no las redimensiona, y nginx acepta hasta 10 MB por archivo. | Con fotos de celular: ~2 a 3 GB por corredora de 150 propiedades. Redimensionadas a ~1.600 px: ~0,3 GB. |
| Frontend | Carga inicial de 137 kB gzip (4 archivos). La app completa pesa 370 kB comprimidos, con las fuentes. | Las respuestas de la API pesan de 0,1 a 2 kB comprimidas. El tráfico lo dominan las fotos, no la API. |
| Normativa | Ley 21.719, vigente desde el 1 de diciembre de 2026 | Respaldos, cifrado y registro de accesos. Los datos en Chile evitan las reglas de transferencia internacional. |

### 5.2 Cómo se midió

- **Entorno:** el stack de Docker del repo, en un Ryzen 7 5800X (16 hilos). Se usó una base aislada, `nua_sizing`, que se borró al terminar. La base de desarrollo no se tocó.
- **Datos:** una corredora sintética creada por la API real, con 150 propiedades, 110 propietarios, 130 arrendatarios, 130 contratos de 12 meses (1.560 cuotas), 779 pagos registrados, 300 gastos y 130 evaluaciones de riesgo.
- **Servidor:** gunicorn como en `docker-compose.prod.yml` (3 workers sync, `DEBUG=False`).
- **Carga:** de 1 a 16 clientes, 15 a 20 segundos por nivel, sobre 12 endpoints con los pesos de una sesión típica: Resumen, Arriendos, Pagos, ficha del contrato, Propiedades, Personas, Gastos y scoring.
- **Cómo se leyó cada cifra:** la CPU de cada worker, desde `/proc`; la de PostgreSQL, desde el cgroup del contenedor; la memoria (RSS, PSS y propia), desde `/proc/<pid>/smaps_rollup`. Para emular una VM de 2 vCPU, los workers y PostgreSQL se fijaron a las mismas 2 CPU.
- **Conexiones persistentes:** se probaron con `CONN_MAX_AGE = 60` en un archivo de settings temporal, sin cambiar el código.
- **Traslado a Google Cloud:** un vCPU de e2 es un hilo de un procesador más lento que el Ryzen. Se aplica un factor conservador de ×2 a la CPU medida.
- **Demanda supuesta en hora punta:** 0,22 peticiones por segundo por corredora. Equivale a 0,9 usuarios activos que cambian de página cada 20 segundos, con unas 5 llamadas por página.

### 5.3 Proveedor

Se recomienda **Google Cloud en Santiago (`southamerica-west1`)**:

- Es la región de un hiperescalador que opera en Chile desde 2021, con PostgreSQL administrado (Cloud SQL), Cloud Run y Cloud Storage. La latencia desde Santiago es menor a 10 ms.
- Los datos personales de arrendatarios y propietarios quedan en Chile.
- AWS anunció una región en Chile para fines de 2026, pero a la fecha no está confirmado que opere. Conviene volver a evaluar cuando abra.
- Un VPS barato fuera de Chile (Hetzner, DigitalOcean) no se recomienda: no tiene región en Sudamérica, la latencia es mayor y los datos personales quedan en el extranjero.

### 5.4 Etapas

#### Etapa A: mínima (piloto UAT y lanzamiento, hasta 25 corredoras)

Es el `docker-compose.prod.yml` actual en una sola VM.

| Componente | Especificación | US$ al mes |
| :--- | :--- | ---: |
| VM e2-medium | 2 vCPU compartidas, 4 GB de RAM; nginx, gunicorn con 3 workers y PostgreSQL 16 en contenedores | 34,98 |
| Disco pd-balanced | 40 GB (sistema, base de datos y archivos) | 5,72 |
| Snapshots del disco | diarios, con 7 días de retención | ~1,50 |
| Respaldo lógico | `pg_dump` diario cifrado a Cloud Storage, con 30 días de retención | ~0,50 |
| IP externa estática | — | ~3,65 |
| Tráfico de salida | ~20 GB | ~2,50 |
| DNS, TLS y caché | Cloudflare Free | 0 |
| **Total** | | **≈ 49 ($47.500 ≈ 1,15 UF)** |

- Con un compromiso de uso por un año en la VM (US$22,04 en vez de US$34,98), el total baja a **≈ US$36**.
- **Memoria (medida):** el sistema y Docker usan ~0,4 GB, gunicorn ~0,65 GB y PostgreSQL ~0,7 GB (`shared_buffers` de 512 MB más las conexiones). nginx, Celery y Redis, cuando existan, suman ~0,25 GB. En total son ~2 GB de 4 GB, con un 50% de holgura. Una e2-small (2 GB) quedaría sin holgura.
- **Pérdida máxima de datos (RPO):** 24 horas. **Tiempo de recuperación (RTO):** unas 2 horas.
- **Riesgo:** es un solo servidor. Si cae la VM, cae todo.

#### Etapa B: suficiente (producción, de 25 a 150 corredoras)

| Componente | Especificación | US$ al mes |
| :--- | :--- | ---: |
| VM de la aplicación e2-standard-2 | 2 vCPU, 8 GB; nginx y gunicorn con 5 workers (más Celery y Redis cuando existan) | 69,95 |
| Disco de la VM | pd-balanced, 30 GB | 4,29 |
| Cloud SQL PostgreSQL 16 Enterprise | 1 vCPU y 3,75 GB, en una zona | 69,00 |
| Disco y respaldos de Cloud SQL | SSD de 10 GB con crecimiento automático (150 corredoras ocupan ~0,3 GB al año); respaldos diarios de 7 días y recuperación a un punto en el tiempo (PITR) | ~4,00 |
| Cloud Storage | fotos redimensionadas, boletas y logos (~45 GB) | ~1,50 |
| IP y salida | ~60 GB | ~11,00 |
| Staging | e2-small encendida solo para pruebas, con disco de 20 GB | ~11,00 |
| Secretos, logs, métricas y alertas | Secret Manager, Cloud Logging y Monitoring (capa gratuita), Sentry Developer, UptimeRobot | 0 |
| **Total** | | **≈ 171 ($165.900 ≈ 4,0 UF)** |

- Con compromiso de un año en la VM y en Cloud SQL, el total baja a **≈ US$128** (3,0 UF).
- **Si las fotos no se redimensionan:** el almacenamiento sube a ~375 GB (US$10 más al mes) y la salida, entre US$25 y US$55 más, según cuántas fotos se miren.
- **Memoria (medida):** 5 workers, Celery, Redis, nginx y el sistema usan ~1,5 GB de 8 GB. Los 8 GB vienen con las 2 vCPU dedicadas, no porque se necesiten. Para ahorrar US$35 al mes se podría usar una e2-medium (4 GB), aceptando el núcleo compartido.
- **RPO:** 5 minutos o menos (PITR). **RTO:** alrededor de 1 hora.
- Es la configuración **mínima suficiente** para cobrar a clientes: la base de datos queda administrada, con respaldos automáticos, y la aplicación se separa de los datos.

#### Etapa C: escala (de 150 a 500 corredoras)

| Componente | Especificación | US$ al mes |
| :--- | :--- | ---: |
| Aplicación | 2 VM e2-standard-2 en un grupo administrado | 140 |
| Balanceador | HTTPS (regla de reenvío más datos procesados) | ~20 |
| Cloud SQL | 2 vCPU y 7,5 GB en alta disponibilidad regional, con 20 GB de SSD | ~290 |
| Worker | VM e2-medium con Celery y Redis | 35 |
| Cloud Storage | ~150 GB, con fotos redimensionadas | ~5 |
| Salida | ~200 GB | ~24 |
| Staging | — | ~11 |
| **Total** | | **≈ 525 ($509.300 ≈ 12,3 UF)** |

Con compromiso de un año, el total baja a **≈ US$390** (9,2 UF). Esta etapa se justifica por la alta disponibilidad más que por la capacidad (ver 5.5).

### 5.5 Capacidad medida por etapa

Peticiones por segundo al 70% de uso de la CPU, con el factor ×2 de la sección 5.2. Cada corredora genera 0,22 peticiones por segundo en hora punta.

| Etapa y recurso que limita | Código actual | Con conexiones persistentes |
| :--- | :--- | :--- |
| A: e2-medium (≈ 1 vCPU sostenido), con app y base juntas | ~11 por segundo ≈ **50 corredoras** | ~24 por segundo ≈ **110 corredoras** |
| B: CPU de la VM de la app (e2-standard-2) | ~56 por segundo ≈ 250 corredoras | ~70 por segundo ≈ 320 corredoras |
| B: CPU de Cloud SQL (1 vCPU) | ~19 por segundo ≈ **85 corredoras** | ~74 por segundo ≈ **340 corredoras** |

Lo que se desprende de la tabla:

- **La etapa A cubre sus 25 corredoras con 2 a 4 veces de margen.** El paso a la etapa B a las 25 corredoras se debe al riesgo (un solo servidor y RPO de 24 horas), no a la capacidad.
- **Con el código actual, Cloud SQL de 1 vCPU se satura cerca de las 85 corredoras,** antes de las 150 que debe cubrir la etapa B. Activar las conexiones persistentes (sección 5.7) es requisito de la etapa B. Con ellas, la etapa B aguanta unas 300 corredoras.
- **La proyección pasa a la etapa C a las 150 corredoras,** por prudencia.

**Cuándo pasar de etapa** (cualquiera de estas condiciones):

- La CPU se mantiene sobre el 60% o la RAM sobre el 75%.
- El p95 de las respuestas supera los 800 ms.
- Las conexiones a la base de datos pasan del 70%.
- La cantidad de corredoras llega al 80% de la capacidad de la tabla, o un cliente exige un SLA de 99,9%.

### 5.6 Costo de infraestructura por corredora

| Etapa | Pocas corredoras | Etapa llena |
| :--- | :--- | :--- |
| A | 10 corredoras: 0,12 UF cada una | 25 corredoras: 0,05 UF |
| B | 30 corredoras: 0,13 UF | 150 corredoras: 0,03 UF |
| C | 160 corredoras: 0,08 UF | 500 corredoras: 0,02 UF |

Con un ingreso medio de 1,53 UF, desde las 10 corredoras la infraestructura no supera el 10% del ingreso. La proyección de la sección 7 redondea las etapas hacia arriba: US$50, US$180 y US$540.

### 5.7 Brechas técnicas antes de producción

Encontradas al medir:

- **Conexiones persistentes a PostgreSQL** (`CONN_MAX_AGE = 60` y `CONN_HEALTH_CHECKS = True` en `settings.py`). Hoy cada petición abre una conexión nueva. Con el cambio, medido:
  - el rendimiento se duplica (de 103 a 204 peticiones por segundo con 3 workers);
  - la latencia baja de 21 a 9 ms;
  - la CPU de PostgreSQL baja de 18,5 a 4,7 ms por petición.

  Es requisito para la etapa B.
- **Redimensionar las fotos al subirlas.** Hoy se guardan tal como llegan, de hasta 10 MB. Pillow ya está instalado. Reduce unas 10 veces el almacenamiento y el tráfico, y aleja a las corredoras de su límite de plan.
- **Archivos privados.** nginx sirve `/media/` sin autenticación y con el nombre original del archivo, así que una boleta o una foto queda a la vista de quien tenga la URL. Por la Ley 21.719 conviene un bucket privado con URLs firmadas de corta duración.
- **`--preload` de gunicorn solo con `OMP_NUM_THREADS=1`.** Con el modelo cargado antes del fork, `/api/scoring/predict/` se cuelga (OpenMP de LightGBM) y gunicorn mata al worker. Con `OMP_NUM_THREADS=1` funciona y la memoria baja ~15% (de 478 a 409 MB de PSS con 3 workers). Hoy `docker-compose.prod.yml` no usa `--preload`, así que no está afectado.

Que ya se sabían:

- **Archivos en Cloud Storage:** pasar los archivos subidos a Cloud Storage con `django-storages[google]`. Hoy van al volumen local `media_prod_data`. Es necesario para la etapa B.
- **Credenciales:** `docker-compose.prod.yml` trae una contraseña de base de datos por defecto y `ALLOWED_HOSTS=*`. Los secretos deben ir a Secret Manager o a un `.env` del servidor, y los hosts deben quedar fijos.
- **CORS:** `CORS_ALLOW_ALL_ORIGINS = True` debe limitarse al dominio propio.
- **Sesión:** el access token JWT dura 7 días. Hay que acortarlo, por la Ley 21.719 y por buenas prácticas.
- **Respaldos:** el script de `pg_dump` y una prueba de restauración mensual.
- **Celery y Redis:** para los avisos y comprobantes. En la etapa B corren en la misma VM, sin costo adicional.

## 6. Estructura de costos

| Costo | Año 1 | Año 2 | Año 3 |
| :--- | :--- | :--- | :--- |
| Infraestructura (sección 5) | 1,2 UF al mes; 4,0 UF desde las 25 corredoras | 4,0 UF al mes | 4,0 UF; 12,3 UF desde las 150 corredoras |
| Contador PYME | 2 UF al mes | 2 UF al mes | 2 UF al mes |
| Dominio .cl | ~$10.000 al año | ídem | ídem |
| Google Workspace | US$7 al mes, 1 usuario | 2 usuarios | 3 usuarios |
| Correo transaccional (Brevo, Resend o SES) | capa gratuita | capa gratuita | ~US$20 desde las 100 corredoras |
| Sentry | gratis | gratis | US$26 al mes desde las 150 corredoras |
| Pasarela de pago (Flow, tarjeta de crédito) | ~2,95% + IVA de lo cobrado con tarjeta (se supone el 40% de los cobros) | ídem | ídem |
| Marketing | 4 UF al mes | 8 UF al mes | 12 UF al mes |
| Sueldos | 0: el fundador está en el Proyecto de Título | 35 UF al mes: el fundador (≈ $1,45 millones brutos) | 60 UF al mes: el fundador (40 UF) más soporte y ventas a media jornada (20 UF) |
| Contingencia | 10% de los costos que no son sueldos | ídem | ídem |
| Costos únicos | Abogado (términos, política de privacidad y contrato de encargo de tratamiento, Ley 21.719): ~15 UF. Constitución de la SpA: ~2 UF. | — | — |

Los costos cloud se facturan en dólares. Si el dólar sube un 20%, la infraestructura sube un 20%, pero sigue siendo menos del 10% del ingreso.

## 7. Proyección a tres años

### 7.1 Supuestos

- **Altas por mes, escenario base:**

  | Período | Altas por mes |
  | :--- | ---: |
  | Meses 1 a 6 | 2 |
  | Meses 7 a 12 | 3 |
  | Año 2 | 5 |
  | Año 3 | 7 |

  El escenario conservador usa la mitad de esas altas y el optimista, 1,6 veces.
- **Churn mensual:** 3% el año 1, 2,5% el año 2 y 2% el año 3.
- **Mezcla de planes:** Independiente 25%, Independiente Plus 20%, Corredora 30%, Pro 18% y Empresa 7%. Da un ingreso medio de lista de 1,60 UF.
- **Pago anual:** lo elige el 25%. Con ese descuento, el ingreso medio efectivo es de **1,53 UF ($63.168)**.
- **Lanzamiento:** se hace después del UAT, y 4 de las 5 corredoras piloto pasan a pagar.
- **Socios fundadores:** las primeras 20 corredoras tienen un 25% de descuento durante 12 meses.
- No se cuentan los ingresos adicionales de la sección 8.

### 7.2 Escenario base

| Año | Corredoras al cierre | MRR al cierre | Ingresos del año | Costos del año | Resultado | Acumulado |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 29 | 39,1 UF ($1,6 M) | 244,8 UF ($10,1 M) | 107,6 UF ($4,4 M) | 137,2 UF ($5,7 M) | 120,2 UF |
| 2 | 74 | 112,6 UF ($4,7 M) | 977,7 UF ($40,4 M) | 627,5 UF ($25,9 M) | 350,2 UF ($14,5 M) | 470,4 UF |
| 3 | 133 | 203,6 UF ($8,4 M) | 1.964,6 UF ($81,1 M) | 1.001,9 UF ($41,4 M) | 962,8 UF ($39,8 M) | 1.433,2 UF ($59,2 M) |

El resultado positivo del año 1 **no es una ganancia real**: es el tiempo del fundador, que no se paga. El negocio se pone a prueba en el año 2, cuando entra el sueldo.

### 7.3 Escenarios

| Escenario | Corredoras (años 1 / 2 / 3) | Ingresos del año 3 | Resultado del año 3 | Acumulado a 36 meses | Equilibrio con sueldos |
| :--- | :--- | ---: | ---: | ---: | :--- |
| Conservador | 16 / 38 / 67 | 998,8 UF ($41,3 M) | 16,0 UF | −82,5 UF ($−3,4 M) | mes 23 |
| Base | 29 / 74 / 133 | 1.964,6 UF ($81,1 M) | 962,8 UF | 1.433,2 UF | mes 14 |
| Optimista | 44 / 117 / 212 | 3.123,6 UF ($129,0 M) | 2.012,0 UF | 3.173,7 UF | mes 13 |

**Sensibilidad** (escenario base, año 3):

| Cambio | Corredoras al cierre | Resultado del año 3 | Equilibrio |
| :--- | ---: | ---: | :--- |
| Precio 20% más bajo | 133 | 575,9 UF | mes 16 |
| Churn 1,5 puntos más alto | 112 | 690,0 UF | mes 15 |
| Ambos | 112 | 358,1 UF | mes 17 |

### 7.4 Punto de equilibrio

| Situación | Costo mensual | Corredoras necesarias |
| :--- | ---: | ---: |
| Sin sueldos (año 1) | ~12 UF | **8** |
| Con el sueldo del fundador (año 2) | ~52 UF | **34** |
| Con fundador y soporte (año 3) | ~84 UF | **55** |

## 8. Ingresos adicionales

**Disponibles ya**, con el ajuste de límites por corredora (`Organization.max_*` en el admin de Django):

| Adicional | Precio (+ IVA) |
| :--- | :--- |
| Usuario adicional | 0,15 UF al mes |
| 10 GB adicionales | 0,10 UF al mes |
| 50 propiedades adicionales | 0,25 UF al mes, para no obligar a subir de plan |
| Migración asistida desde Excel u otro sistema | 2 UF, una sola vez |

**Hoja de ruta** (no entra en la proyección):

- **Cobro en línea al arrendatario** (Webpay o Khipu), con un cargo por transacción.
- **Liquidaciones al propietario, portal y contratos en PDF:** alcanzan a NUVO y permiten subir el precio de lista.
- **Firma electrónica:** reventa con margen.
- **Sugerencia de precio de arriendo** (objetivo 3), como función de los planes altos.
- **Informe comercial de terceros** al evaluar a un postulante, cobrado al costo más un margen.

## 9. Indicadores unitarios

| Indicador | Valor |
| :--- | :--- |
| Ingreso medio por corredora (ARPA) | 1,53 UF al mes ($63.168) |
| Costo directo por corredora (infraestructura, pasarela y correo) | 0,05 a 0,17 UF al mes |
| Margen bruto, sin soporte | 89% a 97% |
| Vida media del cliente | 33 a 50 meses (churn de 3% a 2%) |
| Valor del cliente en su vida (LTV = ARPA × margen ÷ churn) | 1,53 × 0,9 ÷ 0,025 ≈ **55 UF** |
| Costo de adquisición (CAC), solo marketing | 1,6 a 1,7 UF |
| CAC con el tiempo de venta del fundador (~6 horas por cierre: demo, prueba y migración) | ≈ 5 UF |
| LTV / CAC | ≈ 11 |
| Meses para recuperar el CAC | 3 a 4 |

## 10. Riesgos y cómo validarlos

| Riesgo | Mitigación |
| :--- | :--- |
| En cobranza, Nua está por detrás de NUVO y SimpleRent | Precio igual o menor, descuento de socio fundador y hoja de ruta comercial (sección 8) |
| El precio no está validado | En el UAT, una encuesta de disposición a pagar (Van Westendorp) a las 5 corredoras piloto antes de fijar la lista |
| El modelo de riesgo está entrenado con datos sintéticos | Validarlo con datos reales del UAT antes de venderlo como diferenciador; mostrarlo como apoyo a la decisión, no como veredicto |
| Hay un solo fundador | Documentación (CLAUDE.md, anexos), tests y despliegue reproducible con Docker |
| Ley 21.719 | Datos en Santiago, contrato de encargo de tratamiento con cada corredora, respaldos, registro de accesos y RLS (fase 7 del plan de la consola) |
| Tipo de cambio | La infraestructura es menos del 10% del ingreso, y el compromiso de uso fija el precio por un año |

## Fuentes

- UF de noviembre de 2026: [Rankia (SII)](https://www.rankia.cl/blog/sii/7541791-valor-uf-hoy-6-noviembre-2026-41-279-51), [UF Hoy](https://www.uf-hoy.com/valor-uf-noviembre-2026.html)
- Precios de Compute Engine en Santiago: [gcloud-compute.com](https://gcloud-compute.com/southamerica-west1.html)
- Precios de Cloud SQL en Santiago: [bytebase db-standard-1](https://www.bytebase.com/dbcost/cloudsql/instance/db-standard-1/), [bytebase db-g1-small](https://www.bytebase.com/dbcost/cloudsql/instance/db-g1-small/)
- Cloud Run por niveles: [Google Cloud](https://cloud.google.com/run/pricing). Calculadora: [Google Cloud Pricing Calculator](https://cloud.google.com/products/calculator)
- Región de AWS en Chile: [InvestChile](https://blog.investchile.gob.cl/en/2026/aws-invests-us4-billion), [DCD](https://www.datacenterdynamics.com/en/news/amazon-to-invest-4bn-in-chile-data-center-region/)
- Competencia: [NUVO](https://nuvo.cl/), [RentManager](https://www.rentmanager.cl/), [SimpleRent](https://www.simplerent.cl/), [Iorgos](https://www.iorgos.com/realtor-manager), [Arrenda](https://arrenda.cl/)
- Mercado del corretaje: [Emol 2025](https://www.emol.com/noticias/Economia/2025/08/27/1176126/corredores-de-propiedades.html), [RE/MAX](https://info.remax.cl/chile-menor-regulacion-corretaje-propiedades), [Popestate](https://www.popestate.com/corretaje-inmobiliario-en-chile), [Rankia](https://www.rankia.cl/blog/mejores-opiniones-chile/4102780-ranking-corredoras-propiedades)
- Hogares arrendatarios: [CASEN 2024, USS](https://politicaspublicas.uss.cl/wp-content/uploads/2026/03/260119-CASEN-2024-Vivienda-y-arriendo.pdf), [The Clinic / Inciti](https://www.theclinic.cl/2026/07/13/subsidio-de-arriendo-2026-cubrira-solo-al-05-de-los-mas-de-17-millones-de-hogares-que-viven-en-alquiler-en-chile/amp/)
- Comisiones de pasarelas (fuente secundaria): [Guía de Software](https://www.guiadesoftware.com/blog/mejor-pasarela-pago-chile)
