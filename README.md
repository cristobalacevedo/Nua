# Nua - Sistema de Gestión Inmobiliaria (Monorepo)

Este repositorio unifica el backend (**Django REST Framework**) y el frontend (**React Vite**) de la plataforma **Nua**, completamente contenerizado con **Docker**, **Docker Compose** y **PostgreSQL 16**.

---

## 🏗️ Arquitectura del Repositorio

```
Nua/
├── .env                    # Variables de entorno locales
├── .env.example            # Plantilla de variables de entorno
├── .gitignore              # Reglas de exclusión para Git
├── docker-compose.yml      # Entorno de desarrollo (Hot Reload)
├── docker-compose.prod.yml # Entorno de producción (Gunicorn + Nginx)
├── README.md               # Este documento
│
├── backend/                # API REST con Django 6 y PostgreSQL
│   ├── Dockerfile          # Imagen Python 3.12-slim con libpq
│   ├── entrypoint.sh       # Espera a la BD y corre migraciones automáticas
│   ├── requirements.txt    # Dependencias (Django, DRF, psycopg2-binary, etc.)
│   ├── manage.py
│   ├── seed_core_data.py   # Siembra de regiones, comunas, bancos y superusuario
│   ├── accounts/           # Gestión de usuarios y autenticación JWT
│   ├── core/               # Regiones, comunas, bancos, notificaciones
│   ├── people/             # Propietarios (Landlords) y Arrendatarios (Tenants)
│   ├── properties/         # Inmuebles, contratos de arriendo y pagos
│   └── nua_backend/        # Configuración principal de Django (settings, URLs)
│
└── frontend/               # Aplicación Web React 18 + Vite + Tailwind CSS
    ├── Dockerfile          # Contenedor de desarrollo con HMR
    ├── Dockerfile.prod     # Construcción optimizada servida con Nginx
    ├── nginx.conf          # Servidor web y proxy reverso para producción
    ├── package.json
    ├── vite.config.js      # Configuración de Vite con polling para Docker
    └── src/                # Componentes, vistas y estado (Zustand, React Query)
```

---

## 📋 Requisitos Previos

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalado y en ejecución en Windows (asegúrate de que el motor Linux esté activo).
- [Git](https://git-scm.com/) instalado.

---

## 🚀 Inicio Rápido con Docker

### 1. Iniciar Docker Desktop
Asegúrate de que la aplicación Docker Desktop esté abierta y en estado **Running**.

### 2. Levantar el ecosistema completo
Abre una terminal en la raíz de esta carpeta (`Nua`) y ejecuta:

```bash
docker compose up --build
```

Esto descargará e iniciará automáticamente:
1. **Base de Datos**: PostgreSQL 16 Alpine en el puerto `5432`.
2. **Backend**: Django 6 aplicando migraciones automáticamente en el puerto `8000`.
3. **Frontend**: React Vite con recarga en caliente en el puerto `5173`.

---

## 🔑 Inicialización de Datos y Superusuario

Una vez que los contenedores estén corriendo, abre otra terminal en la carpeta `Nua` y ejecuta:

### Cargar datos maestros (Chile) y superusuario:
```bash
docker compose exec backend python seed_core_data.py
```
Este comando cargará:
- **Superusuario administrador**:
  - **Usuario**: `admin`
  - **Contraseña**: `admin123`
- Las 16 regiones oficiales de Chile y todas sus comunas.
- Bancos y tipos de cuenta bancaria.
- Tipos de propiedad (Casa, Departamento, Oficina, etc.).
- Sincronizará las secuencias de IDs en PostgreSQL.

### (Opcional) Cargar datos de prueba vía API:
```bash
docker compose exec backend python seed_api.py
```

---

## 🌐 URLs y Servicios Disponibles

| Servicio | URL | Descripción |
| :--- | :--- | :--- |
| **Frontend Web** | [http://localhost:5173](http://localhost:5173) | Interfaz de usuario interactiva |
| **Documentación Swagger** | [http://localhost:8000/api/docs/](http://localhost:8000/api/docs/) | Documentación interactiva OpenAPI |
| **Django Admin** | [http://localhost:8000/admin/](http://localhost:8000/admin/) | Panel de administración de Django |
| **ReDoc** | [http://localhost:8000/api/redoc/](http://localhost:8000/api/redoc/) | Documentación alternativa de la API |
| **PostgreSQL** | `localhost:5432` | BD: `nua_dev` / Usuario: `nua_user` |

---

## 📦 Cómo Subir este Proyecto a GitHub

Este repositorio ya está inicializado localmente con Git y contiene su primer commit listo. Para vincularlo a tu cuenta de GitHub:

1. Ingresa a [GitHub](https://github.com/new) y crea un nuevo repositorio llamado `Nua` (deja desmarcada la opción de inicializar con README).
2. En tu terminal dentro de la carpeta `Nua`, ejecuta:

```bash
git remote add origin https://github.com/<tu-usuario>/Nua.git
git branch -M main
git push -u origin main
```

*(Si usas SSH, reemplaza la URL por `git@github.com:<tu-usuario>/Nua.git`)*

---

## 🛠️ Comandos Útiles

- **Ver logs en tiempo real**:
  ```bash
  docker compose logs -f
  ```
- **Detener los contenedores**:
  ```bash
  docker compose down
  ```
- **Detener y limpiar volúmenes (reiniciar BD desde cero)**:
  ```bash
  docker compose down -v
  ```
- **Crear nuevas migraciones de Django**:
  ```bash
  docker compose exec backend python manage.py makemigrations
  docker compose exec backend python manage.py migrate
  ```
- **Entrar a la consola interactiva de Django**:
  ```bash
  docker compose exec backend python manage.py shell
  ```
- **Entrar a la terminal interactiva de PostgreSQL**:
  ```bash
  docker compose exec db psql -U nua_user -d nua_dev
  ```
