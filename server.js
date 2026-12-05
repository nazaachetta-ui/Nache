const http = require("http");
const fs = require("fs");
const path = require("path");
const GestorRegistrarRecepcionBolsin = require("./gestor/GestorRegistrarRecepcionBolsin");
const { GestorAutenticacion, ErrorAutenticacion } = require("./gestor/GestorAutenticacion");
const { crearPersistencia } = require("./persistencia");

const PORT = process.env.PORT || 3000;
const NOMBRE_COOKIE = "sid";
const MAX_CUERPO = 1024 * 1024;
let autenticacion;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    const token = leerCookie(req, NOMBRE_COOKIE);
    const activa = autenticacion.obtenerSesion(token);

    if (req.method === "GET" && url.pathname === "/") {
      if (!activa) return redirigir(res, "/login");
      return servirArchivo(res, path.join(__dirname, "pantalla", "index.html"));
    }

    if (req.method === "GET" && url.pathname === "/login") {
      if (activa) return redirigir(res, "/");
      return servirArchivo(res, path.join(__dirname, "pantalla", "login.html"));
    }

    if (req.method === "GET" && url.pathname.startsWith("/pantalla/")) {
      return servirArchivo(res, path.join(__dirname, url.pathname));
    }

    if (req.method === "POST" && url.pathname === "/api/login") {
      const cuerpo = await leerCuerpo(req);
      const { token: nuevoToken, datos } = await autenticacion.iniciarSesion(
        cuerpo.usuario,
        cuerpo.contrasenia
      );
      return enviarJson(res, 200, datos, { "Set-Cookie": cookieSesion(nuevoToken) });
    }

    if (req.method === "POST" && url.pathname === "/api/logout") {
      autenticacion.cerrarSesion(token);
      return enviarJson(res, 200, { mensaje: "Sesión cerrada" }, { "Set-Cookie": cookieSesion("", 0) });
    }

    // Desde acá, todo /api/* requiere una sesión iniciada.
    if (url.pathname.startsWith("/api/") && !activa) {
      return enviarJson(res, 401, { mensaje: "Iniciá sesión para continuar.", sesionExpirada: true });
    }

    if (req.method === "GET" && url.pathname === "/api/sesion") {
      return enviarJson(res, 200, autenticacion.describirSesion(activa.sesion));
    }

    const { gestor } = activa || {};

    if (req.method === "GET" && url.pathname === "/api/registrar-recepcion-bolsin") {
      return enviarJson(res, 200, await gestor.registrarRecepcionBolsin());
    }

    const matchRemitos = url.pathname.match(/^\/api\/bolsines\/([^/]+)\/remitos$/);
    if (req.method === "GET" && matchRemitos) {
      const numeroPrecinto = decodeURIComponent(matchRemitos[1]);
      return enviarJson(
        res,
        200,
        await gestor.buscarRemitosAsociadosABolsin(numeroPrecinto)
      );
    }

    if (req.method === "POST" && url.pathname === "/api/solicitar-confirmacion") {
      const cuerpo = await leerCuerpo(req);
      return enviarJson(
        res,
        200,
        await gestor.solicitarConfirmacionOpc(
          cuerpo.numeroPrecinto,
          cuerpo.opcionRecepcionBolsin,
          cuerpo.documentosAfectados
        )
      );
    }

    if (req.method === "POST" && url.pathname === "/api/confirmacion") {
      const cuerpo = await leerCuerpo(req);
      return enviarJson(
        res,
        200,
        await gestor.tomarConfirmacionOpc(
          cuerpo.numeroPrecinto,
          cuerpo.opcionRecepcionBolsin,
          cuerpo.confirmado,
          cuerpo.documentosAfectados
        )
      );
    }

    return enviarJson(res, 404, { mensaje: "Recurso no encontrado" });
  } catch (error) {
    if (error instanceof ErrorAutenticacion) {
      return enviarJson(res, error.estado, { mensaje: error.message });
    }
    if (error instanceof SyntaxError) {
      return enviarJson(res, 400, { mensaje: "El cuerpo de la solicitud no es un JSON válido" });
    }
    if (error.estado === 413) {
      return enviarJson(res, 413, { mensaje: error.message });
    }
    return enviarJson(res, 500, { mensaje: error.message });
  }
});

async function iniciar() {
  const persistencia = crearPersistencia();
  await persistencia.inicializar();
  autenticacion = new GestorAutenticacion({
    usuarioRepositorio: persistencia.repositorios.usuarios,
    crearGestorCU: (sesion) =>
      new GestorRegistrarRecepcionBolsin(null, {
        sesion,
        bolsinRepositorio: persistencia.repositorios.bolsines,
        estadoRepositorio: persistencia.repositorios.estados,
      }),
  });
  server.listen(PORT, () => {
    console.log(`Servidor iniciado en http://localhost:${PORT}`);
  });
}

iniciar().catch((error) => {
  console.error("No se pudo iniciar el servidor:", error);
  process.exit(1);
});

function servirArchivo(res, rutaArchivo) {
  const rutaNormalizada = path.normalize(rutaArchivo);
  const raizPantalla = path.join(__dirname, "pantalla");
  const esIndex = rutaNormalizada === path.join(raizPantalla, "index.html");

  if (!esIndex && !rutaNormalizada.startsWith(raizPantalla)) {
    return enviarJson(res, 403, { mensaje: "Acceso no permitido" });
  }

  fs.readFile(rutaNormalizada, (error, contenido) => {
    if (error) {
      return enviarJson(res, 404, { mensaje: "Archivo no encontrado" });
    }
    const extension = path.extname(rutaNormalizada);
    res.writeHead(200, {
      "Content-Type": contentTypes[extension] || "text/plain; charset=utf-8",
    });
    res.end(contenido);
  });
}

function leerCuerpo(req) {
  return new Promise((resolve, reject) => {
    let datos = "";
    req.on("data", (chunk) => {
      datos += chunk;
      if (datos.length > MAX_CUERPO) {
        const error = new Error("La solicitud es demasiado grande");
        error.estado = 413;
        reject(error);
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(datos ? JSON.parse(datos) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function enviarJson(res, estado, datos, cabeceras = {}) {
  res.writeHead(estado, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...cabeceras,
  });
  res.end(JSON.stringify(datos));
}

function redirigir(res, destino) {
  res.writeHead(302, { Location: destino, "Cache-Control": "no-store" });
  res.end();
}

function leerCookie(req, nombre) {
  const cookies = (req.headers.cookie || "").split(";");
  for (const cookie of cookies) {
    const [clave, ...valor] = cookie.trim().split("=");
    if (clave === nombre) return valor.join("=");
  }
  return null;
}

// HttpOnly: el JS de la página no puede leerla. COOKIE_SECURE=1 si se sirve por HTTPS.
function cookieSesion(token, maxAgeSegundos = 8 * 60 * 60) {
  const secure = process.env.COOKIE_SECURE === "1" ? "; Secure" : "";
  return `${NOMBRE_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSegundos}${secure}`;
}
