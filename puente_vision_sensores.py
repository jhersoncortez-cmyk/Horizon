import argparse
import base64
import json
import os
import time
import cv2
import numpy as np
import psycopg2
import requests

try:
    import serial
except ImportError:
    serial = None

DATABASE_URL = os.environ.get("DATABASE_URL", "")
BACKEND_URL = os.environ.get("BACKEND_URL", "http://127.0.0.1:5000")


def firma_visual(img_bgr, producto="platano"):
    pequena = cv2.resize(img_bgr, (200, 200))

    hsv = cv2.cvtColor(pequena, cv2.COLOR_BGR2HSV)
    hist_hsv = cv2.calcHist([hsv], [0, 1, 2], None, [12, 6, 6], [0, 180, 0, 256, 0, 256])
    cv2.normalize(hist_hsv, hist_hsv)
    vec_color = hist_hsv.flatten().astype(np.float32)
    if np.linalg.norm(vec_color) > 0:
        vec_color /= np.linalg.norm(vec_color)

    gris = cv2.cvtColor(pequena, cv2.COLOR_BGR2GRAY).astype(np.float32)
    gx = cv2.Sobel(gris, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gris, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.clip(cv2.magnitude(gx, gy), 0, 255)
    hist_borde = cv2.calcHist([mag], [0], None, [16], [0, 255])
    cv2.normalize(hist_borde, hist_borde)

    media_local = cv2.blur(gris, (8, 8))
    media_cuad = cv2.blur(gris * gris, (8, 8))
    std_local = np.clip(np.sqrt(np.maximum(media_cuad - media_local * media_local, 0)), 0, 255)
    hist_rugosidad = cv2.calcHist([std_local], [0], None, [16], [0, 255])
    cv2.normalize(hist_rugosidad, hist_rugosidad)

    vec_textura = np.concatenate([hist_borde.flatten(), hist_rugosidad.flatten()]).astype(np.float32)
    if np.linalg.norm(vec_textura) > 0:
        vec_textura /= np.linalg.norm(vec_textura)

    peso_color, peso_textura = (0.20, 0.80) if producto == "pimiento" else (0.85, 0.15)
    vector_final = np.concatenate([vec_color * peso_color, vec_textura * peso_textura]).astype(np.float32)
    if np.linalg.norm(vector_final) > 0:
        vector_final /= np.linalg.norm(vector_final)
    return vector_final


def clasificar_producto_basico(img_bgr):
    hsv = cv2.cvtColor(cv2.resize(img_bgr, (160, 160)), cv2.COLOR_BGR2HSV)
    mask_amarillo = cv2.inRange(hsv, (18, 70, 70), (35, 255, 255))
    mask_rojo1 = cv2.inRange(hsv, (0, 80, 70), (12, 255, 255))
    mask_rojo2 = cv2.inRange(hsv, (168, 80, 70), (180, 255, 255))
    pct_amarillo = float(np.count_nonzero(mask_amarillo)) / mask_amarillo.size * 100.0
    pct_rojo = float(np.count_nonzero(cv2.bitwise_or(mask_rojo1, mask_rojo2))) / mask_rojo1.size * 100.0

    if pct_amarillo >= pct_rojo:
        return "platano", min(99.0, round(55.0 + pct_amarillo * 1.5, 1))
    return "pimiento", min(99.0, round(55.0 + pct_rojo * 1.5, 1))


def comparar_con_bd(img_bgr, producto_candidato):
    if not DATABASE_URL:
        return "optimo", 0.0, None

    conn = psycopg2.connect(DATABASE_URL, sslmode="require")
    cur = conn.cursor()
    cur.execute(
        """
        SELECT etapa_estado, histograma_json, imagen_base64
        FROM referencias_estado
        WHERE producto = %s
        """,
        (producto_candidato,),
    )
    filas = cur.fetchall()
    cur.close()
    conn.close()

    if not filas:
        return "optimo", 0.0, None

    objetivo_vec = firma_visual(img_bgr, producto=producto_candidato)
    mejor_similitud = -1.0
    mejor_etapa = "optimo"
    mejor_ref_b64 = None

    for etapa, hist_json, ref_b64 in filas:
        ref_vec = np.array(json.loads(hist_json), dtype=np.float32)
        if ref_vec.shape != objetivo_vec.shape:
            continue
        if np.linalg.norm(ref_vec) > 0:
            ref_vec = ref_vec / np.linalg.norm(ref_vec)
        cos_sim = float(np.dot(objetivo_vec, ref_vec))
        sim_pct = max(0.0, min(100.0, round((cos_sim + 1.0) * 50.0, 1)))
        if sim_pct > mejor_similitud:
            mejor_similitud = sim_pct
            mejor_etapa = etapa
            mejor_ref_b64 = ref_b64

    return mejor_etapa, max(0.0, mejor_similitud), mejor_ref_b64


def leer_sensores_arduino(puerto_serial):
    if not puerto_serial or serial is None:
        return 180.0, 260.0
    try:
        with serial.Serial(puerto_serial, 9600, timeout=2) as ser:
            time.sleep(1.5)
            for _ in range(10):
                linea = ser.readline().decode("utf-8", errors="ignore").strip()
                if "MQ3" in linea and "MQ135" in linea:
                    partes = dict(item.split(":") for item in linea.split(",") if ":" in item)
                    return float(partes.get("MQ3", 180)), float(partes.get("MQ135", 260))
    except Exception:
        pass
    return 180.0, 260.0


def capturar_imagen(esp_ip=None, foto_local=None):
    if foto_local and os.path.exists(foto_local):
        return cv2.imread(foto_local)
    if esp_ip:
        url = f"http://{esp_ip}/capture"
        resp = requests.get(url, timeout=6)
        resp.raise_for_status()
        arr = np.frombuffer(resp.content, np.uint8)
        return cv2.imdecode(arr, cv2.IMREAD_COLOR)
    raise RuntimeError("Debes indicar --esp-ip o --foto.")


def calcular_estado_final(etapa_visual, mq3, mq135):
    if mq135 >= 650 or mq3 >= 600:
        return "descomposicion"
    if mq135 >= 420 or mq3 >= 380:
        return "maduro_promo" if etapa_visual == "optimo" else etapa_visual
    return etapa_visual


def ejecutar_ciclo(esp_ip=None, foto_local=None, puerto_serial=None):
    img = capturar_imagen(esp_ip=esp_ip, foto_local=foto_local)
    if img is None:
        raise RuntimeError("No se pudo decodificar la imagen.")

    producto, confianza = clasificar_producto_basico(img)
    etapa_bd, similitud_bd, ref_b64 = comparar_con_bd(img, producto)
    mq3, mq135 = leer_sensores_arduino(puerto_serial)
    estado_final = calcular_estado_final(etapa_bd, mq3, mq135)

    ok, buf = cv2.imencode(".jpg", cv2.resize(img, (480, 360)), [int(cv2.IMWRITE_JPEG_QUALITY), 80])
    img_b64 = base64.b64encode(buf.tobytes()).decode("utf-8") if ok else None

    payload = {
        "producto": producto,
        "confianza": confianza,
        "estado": estado_final,
        "etapa_visual_bd": etapa_bd,
        "similitud_bd": similitud_bd,
        "mq3": mq3,
        "mq135": mq135,
        "imagen_base64": img_b64,
        "referencia_base64": ref_b64,
    }

    r = requests.post(f"{BACKEND_URL}/api/deteccion/actual", json=payload, timeout=8)
    r.raise_for_status()
    print("Detección enviada:", {k: v for k, v in payload.items() if "base64" not in k})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--esp-ip", help="IP de la ESP32-CAM, ej: 192.168.1.50")
    parser.add_argument("--foto", help="Ruta de imagen local para probar sin cámara")
    parser.add_argument("--puerto", help="Puerto serial del Arduino, ej: COM3 o /dev/ttyUSB0")
    args = parser.parse_args()
    ejecutar_ciclo(esp_ip=args.esp_ip, foto_local=args.foto, puerto_serial=args.puerto)