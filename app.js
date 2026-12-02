const CONFIG_PRODUCTOS = {
  platano: {
    nombre: "Plátano",
    subtitulo: "Modo manual activo para Plátano (sin cámara).",
    estados: [
      { id: "OPTIMO", texto: "Óptimo / Verde" },
      { id: "MADURO_PROMO", texto: "Maduro / Amarillo" },
      { id: "DESCOMPOSICION", texto: "Descomposición / Rojo" }
    ]
  },
  pimiento: {
    nombre: "Pimiento",
    subtitulo: "Modo manual activo para Pimiento (sin cámara).",
    estados: [
      { id: "OPTIMO", texto: "Óptimo / Verde" },
      { id: "MADURO_PROMO", texto: "Atención / Amarillo" },
      { id: "DESCOMPOSICION", texto: "Descarte / Rojo" }
    ]
  }
};

let productoActivo = null;
const historialManual = [];

function actualizarPantalla() {
  const sel = document.getElementById("pantalla-seleccion");
  const op = document.getElementById("pantalla-operacion");

  if (!productoActivo || !CONFIG_PRODUCTOS[productoActivo]) {
    sel.classList.remove("oculto");
    op.classList.add("oculto");
    return;
  }

  const info = CONFIG_PRODUCTOS[productoActivo];
  sel.classList.add("oculto");
  op.classList.remove("oculto");

  document.getElementById("etiqueta-producto").textContent = `MODO MANUAL • ${info.nombre.toUpperCase()}`;
  document.getElementById("titulo-producto").textContent = `Operación — ${info.nombre}`;
  document.getElementById("subtitulo-producto").textContent = info.subtitulo;

  const select = document.getElementById("estado-clasificacion");
  select.innerHTML = "";
  info.estados.forEach((est) => {
    const opcion = document.createElement("option");
    opcion.value = est.id;
    opcion.textContent = est.texto;
    select.appendChild(opcion);
  });
}

function elegirProducto(producto) {
  if (!CONFIG_PRODUCTOS[producto]) return;
  productoActivo = producto;
  localStorage.setItem("horizon_producto_manual", producto);
  document.getElementById("aviso-guardado").textContent = "";
  actualizarPantalla();
}

function cambiarProducto() {
  productoActivo = null;
  localStorage.removeItem("horizon_producto_manual");
  actualizarPantalla();
}

function guardarRegistro() {
  if (!productoActivo) return;
  const info = CONFIG_PRODUCTOS[productoActivo];
  const estadoId = document.getElementById("estado-clasificacion").value;
  const estadoObj = info.estados.find((e) => e.id === estadoId) || { texto: estadoId };
  const mq3 = Number(document.getElementById("mq3-valor").value || 0);
  const mq135 = Number(document.getElementById("mq135-valor").value || 0);

  historialManual.unshift({
    hora: new Date().toLocaleTimeString(),
    producto: info.nombre,
    estado: estadoObj.texto,
    mq3,
    mq135
  });

  renderizarTabla();
  document.getElementById("aviso-guardado").textContent = `Registrado: ${info.nombre} (${estadoObj.texto})`;
}

function renderizarTabla() {
  const tbody = document.getElementById("historial-cuerpo");
  tbody.innerHTML = "";
  historialManual.slice(0, 20).forEach((fila) => {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${fila.hora}</td>
      <td>${fila.producto}</td>
      <td>${fila.estado}</td>
      <td>${fila.mq3}</td>
      <td>${fila.mq135}</td>
    `;
    tbody.appendChild(tr);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const guardado = localStorage.getItem("horizon_producto_manual");
  if (guardado && CONFIG_PRODUCTOS[guardado]) {
    productoActivo = guardado;
  }
  actualizarPantalla();
  renderizarTabla();
});
