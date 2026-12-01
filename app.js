const HORIZON_CONFIG = {
  apiBase: "http://127.0.0.1:5000",
  pollMs: 2000
};

const horizonState = {
  started: false,
  lastDetection: null,
  selectedProduct: null,
  pollId: null
};

function ensureStartBar() {
  if (document.getElementById("horizon-start-panel")) return;

  const target =
    document.querySelector("[data-horizon-start]") ||
    document.querySelector("header") ||
    document.querySelector("main") ||
    document.body;

  const box = document.createElement("div");
  box.id = "horizon-start-panel";
  box.style.cssText =
    "display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px;margin:12px 0;border-radius:10px;background:#f4f6f8;border:1px solid #d0d7de;";

  box.innerHTML = `
    <button id="btn-horizon-iniciar" type="button" style="padding:10px 18px;font-weight:700;cursor:pointer;border-radius:8px;border:none;background:#16a34a;color:#fff;">
      Iniciar
    </button>
    <span id="horizon-estado-texto" style="font-size:14px;">Presiona Iniciar para detectar con ESP32-CAM y sensores</span>
    <div id="horizon-decision-group" style="display:none;gap:8px;align-items:center;">
      <strong id="horizon-detectado-etiqueta"></strong>
      <button id="btn-horizon-confirmar" type="button" style="padding:8px 14px;cursor:pointer;border-radius:8px;border:none;background:#2563eb;color:#fff;">
        Confirmar
      </button>
      <button id="btn-horizon-rechazar" type="button" style="padding:8px 14px;cursor:pointer;border-radius:8px;border:none;background:#dc2626;color:#fff;">
        Rechazar
      </button>
    </div>
  `;

  target.prepend(box);

  document.getElementById("btn-horizon-iniciar").addEventListener("click", async () => {
    horizonState.started = true;
    horizonState.lastDetection = null;
    document.getElementById("horizon-estado-texto").textContent =
      "Detectando muestra (ESP32-CAM + MQ-3 / MQ-135)...";
    await consultarDeteccion(true);
    iniciarSondeo();
  });

  document.getElementById("btn-horizon-confirmar").addEventListener("click", () => {
    aplicarProducto("platano", true);
  });

  document.getElementById("btn-horizon-rechazar").addEventListener("click", () => {
    aplicarProducto("pimiento", false);
  });
}

function aplicarProducto(producto, confirmado) {
  horizonState.selectedProduct = producto;
  document.getElementById("horizon-decision-group").style.display = "none";
  document.getElementById("horizon-estado-texto").textContent = confirmado
    ? `Confirmado: flujo activo en ${producto.toUpperCase()}`
    : "Rechazado: cambiado automáticamente a PIMIENTO";

  document.querySelectorAll("[data-producto], [data-seccion-producto]").forEach((el) => {
    const val = el.getAttribute("data-producto") || el.getAttribute("data-seccion-producto");
    const match = val === producto;
    el.classList.toggle("active", match);
    el.classList.toggle("is-active", match);
  });

  const selectProd = document.querySelector("#producto, [name='producto']");
  if (selectProd) {
    selectProd.value = producto;
    selectProd.dispatchEvent(new Event("change", { bubbles: true }));
  }

  document.dispatchEvent(
    new CustomEvent("horizon:productoCambiado", {
      detail: { producto, confirmado, deteccion: horizonState.lastDetection }
    })
  );
}

function pintarLecturas(data) {
  if (!data) return;
  horizonState.lastDetection = data;

  const prod = data.producto === "pimiento" ? "pimiento" : "platano";
  const label = document.getElementById("horizon-detectado-etiqueta");
  const group = document.getElementById("horizon-decision-group");
  if (label && group) {
    const sim = data.similitud_bd != null ? ` | Similitud BD: ${data.similitud_bd}%` : "";
    const est = data.estado ? ` | Estado: ${data.estado}` : "";
    label.textContent = `Detectado: ${prod.toUpperCase()}${sim}${est}`;
    group.style.display = "inline-flex";
  }

  const campos = {
    "#estado-resultado": data.estado,
    "#similitud-resultado": data.similitud_bd != null ? `${data.similitud_bd}%` : null,
    "#mq3-resultado": data.mq3 != null ? `${data.mq3}` : null,
    "#mq135-resultado": data.mq135 != null ? `${data.mq135}` : null,
    "#precio-sugerido": data.precio_sugerido != null ? `S/ ${data.precio_sugerido}` : null
  };

  Object.entries(campos).forEach(([selector, valor]) => {
    if (valor == null) return;
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = valor;
    });
  });

  if (data.imagen_base64) {
    document.querySelectorAll("#vista-camara, img[data-camara]").forEach((img) => {
      img.src = `data:image/jpeg;base64,${data.imagen_base64}`;
    });
  }
}

async function consultarDeteccion(esPost = false) {
  try {
    const res = await fetch(`${HORIZON_CONFIG.apiBase}${esPost ? "/api/escanear" : "/api/deteccion/actual"}`, {
      method: esPost ? "POST" : "GET",
      headers: { "Content-Type": "application/json" },
      body: esPost ? JSON.stringify({ accion: "iniciar" }) : undefined
    });
    if (!res.ok) return;
    const data = await res.json();
    pintarLecturas(data);
  } catch (_) {}
}

function iniciarSondeo() {
  if (horizonState.pollId) clearInterval(horizonState.pollId);
  horizonState.pollId = setInterval(() => {
    if (horizonState.started && !horizonState.selectedProduct) {
      consultarDeteccion(false);
    }
  }, HORIZON_CONFIG.pollMs);
}

function configurarCalculoCostoUnitario() {
  const costoInput = document.querySelector("#costo_lote, [name='costo_lote']");
  const cantInput = document.querySelector("#cantidad_kg, [name='cantidad_kg']");
  const unitInput = document.querySelector("#costo_unitario, [name='costo_unitario']");
  if (!costoInput || !cantInput || !unitInput) return;

  const recalcular = () => {
    const costo = parseFloat(costoInput.value);
    const cant = parseFloat(cantInput.value);
    if (!Number.isNaN(costo) && !Number.isNaN(cant) && cant > 0) {
      unitInput.value = (costo / cant).toFixed(2);
    }
  };

  costoInput.addEventListener("input", recalcular);
  cantInput.addEventListener("input", recalcular);
}

document.addEventListener("DOMContentLoaded", () => {
  ensureStartBar();
  configurarCalculoCostoUnitario();
});