# PPAI-G2

Implementacion del caso de uso 28: Registrar recepcion de bolsin.

Node.js 22 · SQLite · Sequelize.

```bash
npm install
npm start            # http://localhost:3000 (pide iniciar sesión)
npm test
npm run db:reset     # vuelve la base a los datos iniciales
```

Con Docker: `docker compose up --build`.

## Inicio de sesión

Al abrir la app se muestra el login. Usuarios de demostración:

| Comisión Médica | Usuario | Contraseña |
| --- | --- | --- |
| Villa María | `ebolsines` | `villamaria123` |
| Comisión Médica Central | `ebolsines.central` | `central123` |
| Córdoba | `ebolsines.cordoba` | `cordoba123` |

- Las contraseñas se guardan con hash (scrypt + sal), nunca en texto plano.
- La sesión viaja en una cookie `HttpOnly` y vence a las 8 h sin actividad.
- Tras 5 intentos fallidos el usuario queda bloqueado 1 minuto.
- Si servís la app por HTTPS, definí `COOKIE_SECURE=1`.
- Si ya tenías una base creada antes del login, ejecutá `npm run db:reset` para agregar las contraseñas.
