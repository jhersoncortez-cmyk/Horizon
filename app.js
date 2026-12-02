const PERFILES = {
  platano: {
    nombre: "Plátano",
    codigoSerie: "1",
    medioDefecto: 40,
    altoDefecto: 120,
    subtitulo: "Plátano (comando '1') — Umbrales por defecto: descuento 40, prioritaria 24h 120."
  },
  pimiento: {
    nombre: "Pimiento",
    codigoSerie: "2",
    medioDefecto: 20,
    altoDefecto: 60,
    subtitulo: "Pimiento (comando '2') — Umbrales por defecto: descuento 20, prioritaria 24h 60."
  }
};

let productoActivo = null;
let estadoPuerta = 0;
const historial = [];

function evaluarDestino(mq3, mq135, base3, base135, medio, alto) {
  const sube3 = Math.max(0, mq3 - base3);
  const sube135 = Math.max(0, mq135 - base135);
  const mayor = Math.max(sube3, sube135);

  if (mayor >= alto) {
    return { destino: "Prioritaria 24h", mayor };
  }
  if (mayor >= medio) {
    return { destino: "Con descuento", mayor };
  }
  return { destino: "Venta regular", mayor };
}

function mostrarPantalla() {
  const sel = document.getElementById("pantalla-seleccion");
  const op = document.getElementById("pantalla-operacion");

  if (!productoActivo || !PERFILES[productoActivo]) {
    sel.classList.remove("oculto");
    op.classList.add("oculto");
    return;
  }

  const p = PERFILES[productoActivo];
  sel.classList.add("oculto");
  op.classList.remove("oculto");

  document.getElementById("etiqueta-producto").textContent = `MODO MANUAL • ${p.nombre.toUpperCase()}`;
  document.getElementById("titulo-producto").textContent = `Operación — ${p.nombre}`;
  document.getElementById("subtitulo-producto").textContent = p.subtitulo;
  actualizarCalculo();
}

function elegirProducto(prod) {
  if (!PERFILES[prod]) return;
  productoActivo = prod;
  localStorage.setItem("horizon_producto_manual", prod);

  const p = PERFILES[prod];
  document.getElementById("input-medio").value = p.medioDefecto;
  document.getElementById("input-alto").value = p.altoDefecto;
  document.getElementById("aviso-estado").textContent = "";

  enviarComando(p.codigoSerie);
  mostrarPantalla();
}

function cambiarProducto() {
  productoActivo = null;
  localStorage.removeItem("horizon_producto_manual");
  mostrarPantalla();
}

function actualizarCalculo() {
  if (!productoActivo) return;
  const mq3 = Number(document.getElementById("input-mq3").value || 0);
  const mq135 = Number(document.getElementById("input-mq135").value || 0);
  const base3 = Number(document.getElementById("input-base3").value || 0);
  const base135 = Number(document.getElementById("input-base135").value || 0);
  const medio = Number(document.getElementById("input-medio").value || 0);
  const alto = Number(document.getElementById("input-alto").value || 0);

  const res = evaluarDestino(mq3, mq135, base3, base135, medio, alto);

  document.getElementById("val-mq3").textContent = mq3;
  document.getElementById("val-mq135").textContent = mq135;
  document.getElementById("val-puerta").textContent = estadoPuerta === 1 ? "Cerrada" : "Abierta";
  document.getElementById("val-destino").textContent = res.destino;
}

function registrarMedicion() {
  if (!productoActivo) return;
  const p = PERFILES[productoActivo];
  const mq3 = Number(document.getElementById("input-mq3").value || 0);
  const mq135 = Number(document.getElementById("input-mq135").value || 0);
  const base3 = Number(document.getElementById("input-base3").value || 0);
  const base135 = Number(document.getElementById("input-base135").value || 0);
  const medio = Number(document.getElementById("input-medio").value || 0);
  const alto = Number(document.getElementById("input-alto").value || 0);

  const res = evaluarDestino(mq3, mq135, base3, base135, medio, alto);

  historial.unshift({
    hora: new Date().toLocaleTimeString(),
    producto: p.nombre,
    lecturas: `${mq3} / ${mq135}`,
    subida: `+${res.mayor}`,
    destino: res.destino
  });

  renderizarHistorial();
  document.getElementById("aviso-estado").textContent = `Registrado (${p.nombre}): ${res.destino}`;
}

function renderizarHistorial() {
  const tbody = document.getElementById("historial-cuerpo");
  tbody.innerHTML = "";
  historial.slice(0, 20).forEach((item) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${item.hora}</td>
      <td>${item.producto}</td>
      <td>${item.lecturas}</td>
      <td>${item.subida}</td>
      <td>${item.destino}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function enviarComando(cmd) {
  try {
    const res = await fetch("/api/comando", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comando: cmd })
    });
    if (!res.ok) return;
    const data = await res.json();
    if (data.mensaje) {
      document.getElementById("aviso-estado").textContent = data.mensaje;
    }
  } catch (_) {
    // En GitHub Pages (estático) no hay servidor Serial local
  }
}

async function sincronizarSerial() {
  try {
    const res = await fetch("/api/serial", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok || !data.conectado) return;

    estadoPuerta = Number(data.puerta || 0);
    document.getElementById("input-mq3").value = Number(data.mq3 || 0);
    document.getElementById("input-mq135").value = Number(data.mq135 || 0);
    actualizarCalculo();
  } catch (_) {
    // Ignorado en modo estático
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const guardado = localStorage.getItem("horizon_producto_manual");
  if (guardado && PERFILES[guardado]) {
    productoActivo = guardado;
    document.getElementById("input-medio").value = PERFILES[guardado].medioDefecto;
    document.getElementById("input-alto").value = PERFILES[guardado].altoDefecto;
  }
  mostrarPantalla();
  renderizarHistorial();
  setInterval(sincronizarSerial, 1000);
});
