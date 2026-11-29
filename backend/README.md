# Backend local de MauEarning

Este backend local permite crear cuentas, iniciar sesión y enviar enlaces reales
de recuperación por Gmail. No lo publiques en Internet: está preparado para
desarrollo local y no incluye controles de producción como limitación de intentos.

## Requisitos

- PHP 8.1 o posterior.
- Extensiones PHP OpenSSL y PDO SQLite.
- Composer.
- La configuración privada `gmail_local.php` en esta carpeta.

## Iniciar en Windows

1. Abre PowerShell en `app1\backend`. Si no tienes Composer instalado, descarga
   el PHAR oficial y guárdalo localmente:

   ```powershell
   Invoke-WebRequest https://getcomposer.org/download/latest-stable/composer.phar -OutFile composer.phar
   ```

2. Instala PHPMailer (con OpenSSL habilitado para Composer):

   ```powershell
   $phpDir = Split-Path (Get-Command php).Source
   php -d "extension_dir=$phpDir\ext" -d extension=openssl -d extension=zip .\composer.phar install
   ```

   Si ya tienes Composer instalado, puedes usar `composer install` en su lugar.
3. En otra terminal, inicia el backend con `.\start.ps1`.
4. En una tercera terminal, inicia Expo desde `app1` con `npm run web`.

El API queda disponible en `http://localhost:8001`. La base SQLite y sus hashes
se guardan en `backend\data\users.sqlite`; no se almacenan contraseñas en texto
plano. La base se crea automáticamente al recibir la primera solicitud.

Para abrir la app desde un dispositivo físico en la misma red, configura
`expo.extra.apiUrl` en `app.json` con la dirección LAN del equipo, por ejemplo
`http://192.168.1.20:8001`, permite ese puerto en el firewall y reinicia Expo.
También configura la variable `APP_WEB_URL` en la terminal del backend con una
dirección de la app accesible desde ese dispositivo; el valor predeterminado
`http://localhost:8081/` solo sirve en el mismo equipo.
Para que un emulador o dispositivo en una red privada alcance el backend,
inícialo con `.\start.ps1 -Network`; esto expone el servicio en la red local,
así que úsalo únicamente en una red de confianza y deténlo al terminar.

La app debe usar una conexión HTTPS y un backend con controles adicionales antes
de cualquier despliegue. Mantén `gmail_local.php`, `data` y `vendor` privados.
