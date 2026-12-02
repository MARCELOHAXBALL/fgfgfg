# Drive Video Studio AI — Proyecto Android APK (Capacitor)

Este paquete contiene el proyecto completo listo para generar el archivo **`.apk`** instalable en Android, con todas las funciones táctiles:
- **Subtítulos arrastrables con el dedo** (en vista normal y pantalla completa).
- **Botones de salto ±10 segundos** (`-10s` y `+10s Adelante`).
- **Descarga acelerada multi-hilo** (hasta 8 conexiones simultáneas) y **CapacitorHttp** activado para evitar bloqueos CORS en Android.
- **Iconos de aplicación Android** (`ic_launcher.png` en todas las densidades `mdpi` a `xxxhdpi`).
- **Traducción completa de principio a fin** con Groq Whisper + LLM.

---

## Opción 1: Compilar el `.apk` GRATIS en la nube con GitHub Actions (Sin instalar nada en tu PC)
1. Crea un repositorio nuevo en tu cuenta de [GitHub](https://github.com/new) y sube todos los archivos de esta carpeta (incluyendo la carpeta oculta `.github/workflows/build-apk.yml`).
2. Entra a la pestaña **Actions** de tu repositorio y ejecuta **Compilar APK Android (Drive Video Studio AI)**.
3. Espera ~3 minutos y descarga el artefacto **`DriveVideoStudioAI-Android-APK`**, que contiene el archivo **`app-debug.apk`** listo para pasar a tu teléfono e instalar.

---

## Opción 2: Compilar el `.apk` localmente en tu PC (Node.js + Android Studio)
1. Abre una terminal dentro de esta carpeta y ejecuta:
   ```bash
   npm install
   npx cap add android
   npx cap sync android
   ```
2. Para generar el `.apk` directamente desde consola (requiere JDK 17 y Android SDK):
   ```bash
   cd android
   ./gradlew assembleDebug
   ```
   El archivo quedará en: `android/app/build/outputs/apk/debug/app-debug.apk`.
   *(O abre la carpeta `android/` en Android Studio y ve a **Build > Build Bundle(s) / APK(s) > Build APK(s)**).*

> **Nota importante sobre Google Drive en Android:** Como la app no usa las cookies de tu navegador de escritorio, asegúrate de que el enlace de Google Drive tenga el permiso **"Cualquier persona con el enlace"** activado.
