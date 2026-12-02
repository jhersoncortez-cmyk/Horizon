const PERFILES_ARDUINO = {
  platano: {
    nombre: "Plátano",
    medio: 40,
    alto: 120,
    subtitulo: "Plátano — Medio: +40 (Con descuento) | Alto: +120 (Prioritaria 24h) | 9600 baudios."
  },
  pimiento: {
    nombre: "Pimiento",
    medio: 20,
    alto: 60,
    subtitulo: "Pimiento — Medio: +20 (Con descuento) | Alto: +60 (Prioritaria 24h) | 9600 baudios."
  }
};

let productoActivo = null;
const historial = [];

function calcularDestino(mq3, mq135, base3, base135, perfil) {
  const sube3 = Math.max(0, mq3 - base3);
  const sube135 = Math.max(0, mq135 - base135);
  const mayor = Math.max(sube3, sube135);

  if (mayor >= perfil.alto) {
    return { destino: "Prioritaria 24h", led: "D6 Rojo", mayor };
  }
  if (mayor >= perfil.medio) {
    return { destino: "Con descuento", led: "D5 Amarillo", mayor };
  }
  return { destino: "Venta regular", led: "D4 Verde", mayor };
}

function actualizarPantalla() {
  const sel = document.getElementById("pantalla-seleccion");
  const op = document.getElementById("pantalla-operacion");

  if (!productoActivo || !PERFILES_ARDUINO[productoActivo]) {
    sel.classList.remove("oculto");
    op.classList.add("oculto");
    return;
  }

  const perfil = PERFILES_ARDUINO[productoActivo];
  sel.classList.add("oculto");
  op.classList.remove("oculto");

  document.getElementById("etiqueta-producto").textContent = `MODO MANUAL • ${perfil.nombre.toUpperCase()}`;
  document.getElementById("titulo-producto").textContent = `Operación — ${perfil.nombre}`;
  document.getElementById("subtitulo-producto").textContent = perfil.subtitulo;
  actualizarDesdeInputs();
}

function elegirProducto(producto) {
  if (!PERFILES_ARDUINO[producto]) return;
  productoActivo = producto;
  localStorage.setItem("horizon_producto_manual", producto);
  document.getElementById("aviso-estado").textContent = "";
  actualizarPantalla();
}

function cambiarProducto() {
  productoActivo = null;
  localStorage.removeItem("horizon_producto_manual");
  actualizarPantalla();
}

function actualizarDesdeInputs() {
  if (!productoActivo) return;
  const perfil = PERFILES_ARDUINO[productoActivo];
  const mq3 = Number(document.getElementById("input-mq3").value || 0);
  const mq135 = Number(document.getElementById("input-mq135").value || 0);
  const base3 = Number(document.getElementById("input-base3").value || 0);
  const base135 = Number(document.getElementById("input-base135").value || 0);
  const puerta = Number(document.getElementById("select-puerta").value || 0);

  const calc = calcularDestino(mq3, mq135, base3, base135, perfil);

  document.getElementById("val-mq3").textContent = mq3;
  document.getElementById("val-mq135").textContent = mq135;
  document.getElementById("val-puerta").textContent = puerta === 1 ? "Cerrada" : "Abierta";
  document.getElementById("val-destino").textContent = calc.destino;
}

function registrarLote() {
  if (!productoActivo) return;
  const perfil = PERFILES_ARDUINO[productoActivo];
  const mq3 = Number(document.getElementById("input-mq3").value || 0);
  const mq135 = Number(document.getElementById("input-mq135").value || 0);
  const base3 = Number(document.getElementById("input-base3").value || 0);
  const base135 = Number(document.getElementById("input-base135").value || 0);
  const puerta = Number(document.getElementById("select-puerta").value || 0);

  const calc = calcularDestino(mq3, mq135, base3, base135, perfil);

  historial.unshift({
    hora: new Date().toLocaleTimeString(),
    producto: perfil.nombre,
    sensores: `${mq3} / ${mq135}`,
    subida: `+${calc.mayor}`,
    destino: calc.destino
  });

  renderizarTabla();
  document.getElementById("aviso-estado").textContent =
    `Guardado (${perfil.nombre}, puerta ${puerta === 1 ? "cerrada" : "abierta"}): ${calc.destino} (${calc.led})`;
}

function renderizarTabla() {
  const tbody = document.getElementById("historial-cuerpo");
  tbody.innerHTML = "";
  historial.slice(0, 20).forEach((item) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${item.hora}</td>
      <td>${item.producto}</td>
      <td>${item.sensores}</td>
      <td>${item.subida}</td>
      <td>${item.destino}</td>
    `;
    tbody.appendChild(tr);
  });
}

async function intentarLeerSerialLocal() {
  try {
    const res = await fetch("/api/serial", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok || !data.conectado) return;

    document.getElementById("input-mq3").value = data.mq3;
    document.getElementById("input-mq135").value = data.mq135;
    document.getElementById("select-puerta").value = String(data.puerta);
    actualizarDesdeInputs();
  } catch (_) {
    // En GitHub Pages (estático) no existe /api/serial y funciona normal sin errores
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const guardado = localStorage.getItem("horizon_producto_manual");
  if (guardado && PERFILES_ARDUINO[guardado]) {
    productoActivo = guardado;
  }
  actualizarPantalla();
  renderizarTabla();
  setInterval(intentarLeerSerialLocal, 1000);
});
