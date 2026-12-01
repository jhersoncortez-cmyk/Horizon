const HORIZON_CONFIG = {
  cloudApiBase: "",
  localApiBase: "http://127.0.0.1:5000",
  deteccionPollMs: 1500,
  lotesPollMs: 2500
};

const horizonState = {
  started: false,
  lastDetection: null,
  selectedProduct: null,
  deteccionTimer: null,
  lotesTimer: null,
  activeApiBase: null
};

function getCandidateBases() {
  const list = [];
  if (HORIZON_CONFIG.cloudApiBase && HORIZON_CONFIG.cloudApiBase.trim() !== "") {
    list.push(HORIZON_CONFIG.cloudApiBase.trim().replace(/\/+$/, ""));
  }
  if (!list.includes(HORIZON_CONFIG.localApiBase)) {
    list.push(HORIZON_CONFIG.localApiBase);
  }
  return list;
}

async function apiFetch(path, options = {}) {
  const bases = horizonState.activeApiBase
    ? [horizonState.activeApiBase, ...getCandidateBases().filter((b) => b !== horizonState.activeApiBase)]
    : getCandidateBases();

  for (const base of bases) {
    try {
      const res = await fetch(`${base}${path}`, {
        headers: { "Content-Type": "application/json" },
        ...options
      });
      if (res.ok) {
        horizonState.activeApiBase = base;
        return await res.json();
      }
    } catch (_) {
      // Intenta la siguiente base
    }
  }
  return null;
}

function encontrarContenedorModos() {
  const candidatos = Array.from(document.querySelectorAll("div, section, article"));
  for (const el of candidatos) {
    const texto = (el.textContent || "").toLowerCase();
    const tienePlatano = texto.includes("plátano") || texto.includes("platano");
    const tienePimiento = texto.includes("pimiento");
    const tieneAutomatico = texto.includes("automático") || texto.includes("automatico");
    const tieneBotones = el.querySelectorAll("button").length >= 2;
    if (tienePlatano && tienePimiento && tieneAutomatico && tieneBotones && el.children.length <= 4) {
      return el;
    }
  }
  return null;
}

function renderizarPanelPrincipal() {
  const panelExistente = document.getElementById("horizon-main-control");
  if (panelExistente) return;

  const contenedorModos = encontrarContenedorModos();
  const target = contenedorModos || document.querySelector("main") || document.body;

  const box = document.createElement("div");
  box.id = "horizon-main-control";
  box.style.cssText =
    "display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;margin:16px auto;max-width:760px;border-radius:12px;background:#ffffff;border:1px solid #d9e2ec;box-shadow:0 4px 14px rgba(15,23,42,0.06);text-align:center;";

  box.innerHTML = `
    <button id="btn-horizon-iniciar" type="button" style="padding:12px 28px;font-size:16px;font-weight:700;cursor:pointer;border-radius:8px;border:none;background:#16a34a;color:#ffffff;">
      Iniciar
    </button>
    <span id="horizon-estado-texto" style="font-size:14px;color:#1e293b;font-weight:500;">
      Presiona Iniciar para conectar con ESP32-CAM y sensores
    </span>
    <span id="horizon-db-badge" style="font-size:12px;padding:4px 10px;border-radius:999px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;">
      API local inactiva
    </span>
    <div id="horizon-decision-group" style="display:none;flex-wrap:wrap;gap:10px;align-items:center;justify-content:center;margin-top:6px;padding:10px 14px;border-radius:10px;background:#f8fafc;border:1px solid #cbd5e1;">
      <strong id="horizon-detectado-etiqueta" style="color:#0f172a;"></strong>
      <button id="btn-horizon-confirmar" type="button" style="padding:8px 16px;font-weight:600;cursor:pointer;border-radius:8px;border:none;background:#2563eb;color:#ffffff;">
        Confirmar
      </button>
      <button id="btn-horizon-rechazar" type="button" style="padding:8px 16px;font-weight:600;cursor:pointer;border-radius:8px;border:none;background:#dc2626;color:#ffffff;">
        Rechazar
      </button>
    </div>
  `;

  if (contenedorModos) {
    contenedorModos.innerHTML = "";
    contenedorModos.appendChild(box);
  } else {
    target.prepend(box);
  }

  document.getElementById("btn-horizon-iniciar").addEventListener("click", async () => {
    horizonState.started = true;
    horizonState.selectedProduct = null;
    horizonState.lastDetection = null;

    document.getElementById("horizon-estado-texto").textContent =
      "Conectado: iniciando detección automática con ESP32-CAM y sensores...";

    await consultarDeteccion(true);
    iniciarSondeoDeteccion();
  });

  // Confirmar -> flujo de plátano
  document.getElementById("btn-horizon-confirmar").addEventListener("click", () => {
    aplicarProducto("platano", true);
  });

  // Rechazar -> cambia automáticamente a pimiento
  document.getElementById("btn-horizon-rechazar").addEventListener("click", () => {
    aplicarProducto("pimiento", false);
  });
}

function aplicarProducto(producto, confirmado) {
  horizonState.selectedProduct = producto;
  document.getElementById("horizon-decision-group").style.display = "none";
  document.getElementById("horizon-estado-texto").textContent = confirmado
    ? `Flujo activo automático en ${producto.toUpperCase()}`
    : "Rechazado: flujo cambiado automáticamente a PIMIENTO";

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
  if (label && group && horizonState.started && !horizonState.selectedProduct) {
    const sim = data.similitud_bd != null ? ` | Similitud BD: ${data.similitud_bd}%` : "";
    const est = data.estado ? ` | Estado: ${data.estado}` : "";
    label.textContent = `Detectado: ${prod.toUpperCase()}${sim}${est}`;
    group.style.display = "flex";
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

function pintarLotesDesdeBD(lotes) {
  const badge = document.getElementById("horizon-db-badge");
  if (!Array.isArray(lotes)) {
    if (badge) {
      badge.textContent = "API local inactiva";
      badge.style.background = "#fee2e2";
      badge.style.color = "#991b1b";
      badge.style.borderColor = "#fca5a5";
    }
    return;
  }

  if (badge) {
    badge.textContent = `Neon conectado (${lotes.length} lotes)`;
    badge.style.background = "#dcfce7";
    badge.style.color = "#166534";
    badge.style.borderColor = "#86efac";
  }

  const ultimoPlatano = lotes.find((l) => l.producto === "platano");
  const ultimoPimiento = lotes.find((l) => l.producto === "pimiento");

  if (ultimoPlatano) {
    document.querySelectorAll("[data-precio-platano]").forEach((el) => {
      el.textContent = `S/ ${Number(ultimoPlatano.precio_sugerido ?? ultimoPlatano.precio_venta ?? 0).toFixed(2)}`;
    });
  }

  if (ultimoPimiento) {
    document.querySelectorAll("[data-precio-pimiento]").forEach((el) => {
      el.textContent = `S/ ${Number(ultimoPimiento.precio_sugerido ?? ultimoPimiento.precio_venta ?? 0).toFixed(2)}`;
    });
  }

  const contenedorLista = document.querySelector("#lotes-en-vivo, [data-lotes-live]");
  if (contenedorLista) {
    contenedorLista.innerHTML = lotes
      .slice(0, 8)
      .map((item) => {
        const precio = Number(item.precio_sugerido ?? item.precio_venta ?? 0).toFixed(2);
        return `<li>#${item.id} · <strong>${item.producto}</strong> (${item.estado_calidad || "optimo"}) · Precio: <strong>S/ ${precio}</strong> · MQ-135: ${item.etileno_ppm ?? 0}</li>`;
      })
      .join("");
  }
}

async function consultarDeteccion(esPost = false) {
  const data = await apiFetch(esPost ? "/api/escanear" : "/api/deteccion/actual", {
    method: esPost ? "POST" : "GET",
    body: esPost ? JSON.stringify({ accion: "iniciar_automatico" }) : undefined
  });
  if (data) pintarLecturas(data);
}

async function consultarLotesEnVivo() {
  const lotes = await apiFetch("/api/lotes");
  pintarLotesDesdeBD(lotes);
}

function iniciarSondeoDeteccion() {
  if (horizonState.deteccionTimer) clearInterval(horizonState.deteccionTimer);
  horizonState.deteccionTimer = setInterval(() => {
    if (horizonState.started && !horizonState.selectedProduct) {
      consultarDeteccion(false);
    }
  }, HORIZON_CONFIG.deteccionPollMs);
}

function iniciarSondeoLotes() {
  consultarLotesEnVivo();
  if (horizonState.lotesTimer) clearInterval(horizonState.lotesTimer);
  horizonState.lotesTimer = setInterval(consultarLotesEnVivo, HORIZON_CONFIG.lotesPollMs);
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
  renderizarPanelPrincipal();
  configurarCalculoCostoUnitario();
  iniciarSondeoLotes();
});