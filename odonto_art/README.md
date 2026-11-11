# OdontoArt

Historia clínica odontológica para IPS — app Flutter + servidor local (Node/React) con **MySQL**.

## Requisitos

- Node.js 18+
- MySQL 8 (o MariaDB 10.5+)

## Base de datos MySQL

1. Cree un usuario (o use `root`) y deje el servidor MySQL en marcha.
2. Copie `server/.env.example` a `server/.env` y ajuste usuario/clave:

```
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=
MYSQL_DATABASE=odonto_art
```

La base `odonto_art` se crea sola al iniciar. El esquema, tarifas CUPS y usuarios demo se aplican automáticamente.

## Arranque del servidor

```bash
npm run install:all
npm run seed
npm run build --prefix client
npm start --prefix server
```

API/UI en http://localhost:3001

Recrear la base (borra datos): `npm run db:fresh`

### Usuarios demo

| Usuario | Clave | Rol |
|---------|-------|-----|
| `admin` | `admin123` | Administrador |
| `odontologo` | `odonto123` | Odontólogo |

## Compilar / ejecutar Flutter

```bash
flutter pub get
flutter run -d chrome
# o
flutter run -d android
```

La app Flutter muestra **OdontoArt** y carga el servidor local en un WebView.

## Estructura

- `lib/` — shell Flutter (marca OdontoArt + WebView)
- `server/` — API Express + **MySQL**
- `client/` — frontend React (historia clínica, agenda, RIPS, etc.)
