# Study Room - Plataforma de Estudio Colaborativo (Frontend)

Aplicación web cliente para Study Room, un espacio digital de estudio colaborativo que permite a los usuarios crear salas privadas, comunicarse mediante mensajería en tiempo real y realizar llamadas de audio, video y compartición de pantalla basadas en WebRTC.

---

## Stack Tecnológico

- **React 19**: Biblioteca principal para la construcción de la interfaz de usuario basada en componentes.
- **TypeScript**: Tipado estático para garantizar mantenibilidad, escalabilidad y detección temprana de errores.
- **Vite**: Entorno de desarrollo y empaquetador de alto rendimiento.
- **Tailwind CSS v4**: Framework de utilidades CSS para el diseño de la interfaz con esquema nocturno.
- **React Router DOM v7**: Gestión del enrutamiento declarativo y estructura de navegación de la aplicación.

---

## Requisitos Previos

Antes de iniciar el entorno de desarrollo, asegúrese de contar con las siguientes herramientas instaladas en el sistema:

- **Node.js**: Versión 22.x (LTS recomendada) y su gestor de paquetes `npm`.
- **Docker** y **Docker Compose**: Requeridos para la ejecución contenerizada e integración completa con el backend.

---

## Instalación y Ejecución Local

Siga estos pasos para ejecutar el servidor de desarrollo de forma local:

1. **Clonar el repositorio y acceder al directorio del frontend:**
   ```bash
   git clone https://github.com/Miniproyecto-II-proyecto-integrador/frontend.git
   ```

2. **Configurar las variables de entorno:**
   Cree un archivo `.env` en la raíz de `frontend/` basándose en `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Asegúrese de definir la variable `VITE_API_URL` apuntando a la dirección del servidor backend (por ejemplo, `http://localhost:3000`).

3. **Instalar las dependencias del proyecto:**
   ```bash
   npm install
   ```

4. **Iniciar el servidor de desarrollo:**
   ```bash
   npm run dev
   ```
   La aplicación estará disponible en `http://localhost:5173`.

---

## Despliegue y Contenedores

### Despliegue Continuo (CI/CD)
El despliegue en producción se encuentra automatizado mediante **Vercel**, integrándose directamente con el repositorio para compilar y publicar los cambios aprobados en la rama principal.

### Ejecución con Docker
El directorio incluye un [Dockerfile](Dockerfile) configurado bajo un esquema **multietapa (multi-stage build)**:
1. **Etapa de construcción (`node:22-alpine`)**: Instala dependencias de forma limpia (`npm ci`) y genera los artefactos estáticos de producción (`npm run build`).
2. **Etapa de servidor (`nginx:alpine`)**: Sirve el contenido compilado desde `/usr/share/nginx/html` en el puerto `80`, incluyendo la regla `try_files $uri $uri/ /index.html;` para soportar el enrutamiento SPA de React Router.

Para levantar el entorno completo (frontend y backend) de manera orquestada, ejecute desde la **raíz del proyecto**:

```bash
docker-compose up --build
```

---

## Foto de perfil

La carga acepta JPG, PNG y WebP de hasta 5 MB. Se envía directamente del
navegador a Firebase Storage bajo `avatars/{uid}/{operationId}.{ext}`; el perfil
solo recibe la URL mediante `PATCH /api/users/me` con el token de Firebase.
Configura `VITE_FIREBASE_STORAGE_BUCKET` con el nombre del bucket (por ejemplo,
`<project-id>.firebasestorage.app`), junto con las demás variables de Firebase
en `.env` y en Vercel. Despliega [storage.rules](storage.rules) en el proyecto
correspondiente antes de habilitar la función:

```bash
firebase deploy --only storage --project <firebase-project-id>
```

Las reglas restringen el acceso por Storage SDK al propietario, permiten crear
archivos propios con tipo y tamaño validados y prohíben sobrescribirlos. Las
imágenes se muestran mediante sus URLs de descarga con token; la eliminación
requiere autenticación del propietario y metadatos de UID coincidentes.

El historial ya devuelve `senderAvatar` y el cliente lo muestra junto con el
avatar de los mensajes nuevos. El contrato realtime disponible en este frontend
no incluye un evento autenticado para avisar que cambió el avatar de una persona conectada. Para
actualizar en vivo las listas de participantes, conexiones WebRTC y mensajes ya
cargados de otros usuarios, hace falta que backend/API publique un evento
Socket.IO limitado a las salas activas del usuario, derivando el UID de la
sesión autenticada y propagando solo `{ uid, avatar }` obtenido del perfil. El
frontend no consulta perfiles privados ni transmite correo u otros datos; hasta
que exista ese evento, los demás participantes verán el avatar nuevo al volver
a entrar o recibir datos actualizados del backend. El avatar propio se actualiza
sin recargar la página.

## Integracion realtime de salas

El frontend consume `room:deleted` con el payload `{ roomId }` y `room:joined` con
`{ roomId, roomName, onlineUsers }`, conforme al contrato actual de backend-realtime.

El frontend consume `room:updated` con el payload `{ roomId, roomName }`. El
backend-realtime actual declara el evento y observa cambios en `nombre` de una
sala activa para emitirlo a los miembros conectados. El frontend filtra el evento
por `roomId` y actualiza simultaneamente el encabezado y el formulario de edición.

### Audio y video del Sprint 4

La sala usa el mismo Socket.IO que el chat para intercambiar señales. Los
navegadores intercambian audio y video mediante WebRTC, con una conexión por
`socketId`. La captura local arranca apagada y pide permiso para cada dispositivo
al activarlo. Si falla un permiso o la conexión multimedia, el chat sigue disponible.

Para probar entre dos participantes:

1. Usa un frontend en HTTPS o en `localhost` y configura `VITE_REALTIME_URL`
   con el backend-realtime que incluye TS-03 y US-09. Verifica que el origen del
   frontend esté permitido por realtime.
2. Confirma con el administrador de Render que realtime esté desplegado con
   `WEBRTC_ICE_SERVERS` configurado. El navegador obtiene esa configuración al
   ingresar a una sala. Los valores TURN se gestionan en Render.
3. Entra con dos cuentas a la misma sala desde dos navegadores o dispositivos.
   Activa la cámara y el micrófono de ambos. Apaga solo la cámara de uno y
   comprueba que el otro sigue recibiendo su audio y ve el avatar o la inicial.
   Usa auriculares si haces la prueba con ambos dispositivos cerca. Si el
   navegador bloquea la reproducción automática, pulsa **Reproducir audio**.
4. Prueba desde dos redes distintas para verificar el uso de TURN cuando se
   necesite. Prueba también salir, volver a ingresar y enviar un mensaje con los
   dispositivos apagados. La etapa visual usa una cuadrícula provisional.

---


## Equipo

- Juan Marin Orozco ([@JuanmoCode](https://github.com/JuanmoCode))
- Juan Diego Ledezma Muñoz ([@Ju4nD1ego](https://github.com/Ju4nD1ego))
- Brandon Alexis Franco Flor ([@BrandoliOrname](https://github.com/BrandoliOrname))
- Isabela Bermudez Moreno ([@isabelabermudez](https://github.com/isabelabermudez))

---

**Proyecto Integrador - MiniProyecto 2**  
Profesor: Fabián Stiven Valencia Córdoba
