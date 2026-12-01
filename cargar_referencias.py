import argparse
import base64
import json
import os
import cv2
import numpy as np
import psycopg2

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_REF_DIR = os.path.join(BASE_DIR, "Referencias")
DATABASE_URL = os.environ.get("DATABASE_URL", "")


def extraer_firma_visual(img_bgr, producto="platano"):
    pequena = cv2.resize(img_bgr, (200, 200))

    # Color (HSV)
    hsv = cv2.cvtColor(pequena, cv2.COLOR_BGR2HSV)
    hist_hsv = cv2.calcHist([hsv], [0, 1, 2], None, [12, 6, 6], [0, 180, 0, 256, 0, 256])
    cv2.normalize(hist_hsv, hist_hsv)
    vec_color = hist_hsv.flatten().astype(np.float32)
    if np.linalg.norm(vec_color) > 0:
        vec_color /= np.linalg.norm(vec_color)

    # Textura (bordes + rugosidad local)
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
    return vector_final.tolist()


def inferir_producto_y_etapa(ruta_completa):
    texto = ruta_completa.lower().replace("\\", "/")

    producto = None
    if "banana" in texto or "platano" in texto or "plátano" in texto:
        producto = "platano"
    elif "pepper" in texto or "pimiento" in texto or "capsicum" in texto:
        producto = "pimiento"

    if "rotten" in texto or "descomp" in texto or "podrid" in texto or "spoiled" in texto:
        etapa = "descomposicion"
    elif "verde" in texto or "unripe" in texto or "green" in texto:
        etapa = "verde"
    elif "madur" in texto or "promo" in texto or "ripe" in texto:
        etapa = "maduro_promo"
    elif "fresh" in texto or "optimo" in texto or "óptimo" in texto or "good" in texto:
        etapa = "optimo"
    else:
        etapa = "optimo"

    return producto, etapa


def cargar_dataset(carpeta_origen, limite_por_categoria=25):
    if not DATABASE_URL:
        raise RuntimeError("Falta configurar DATABASE_URL en las variables de entorno.")
    if not os.path.exists(carpeta_origen):
        raise RuntimeError(f"No existe la carpeta: {carpeta_origen}")

    conn = psycopg2.connect(DATABASE_URL, sslmode="require")
    cur = conn.cursor()

    conteo_cat = {}
    total_insertados = 0

    for root, _, files in os.walk(carpeta_origen):
        for archivo in sorted(files):
            if not archivo.lower().endswith((".jpg", ".jpeg", ".png", ".webp")):
                continue

            ruta = os.path.join(root, archivo)
            producto, etapa = inferir_producto_y_etapa(ruta)
            if not producto:
                continue

            clave = f"{producto}_{etapa}"
            conteo_cat[clave] = conteo_cat.get(clave, 0)
            if limite_por_categoria and conteo_cat[clave] >= limite_por_categoria:
                continue

            img = cv2.imread(ruta)
            if img is None:
                continue

            img_peq = cv2.resize(img, (240, 180))
            ok, buf = cv2.imencode(".jpg", img_peq, [int(cv2.IMWRITE_JPEG_QUALITY), 70])
            if not ok:
                continue

            b64 = base64.b64encode(buf.tobytes()).decode("utf-8")
            firma_json = json.dumps(extraer_firma_visual(img, producto=producto))
            rel_path = (
                os.path.relpath(ruta, BASE_DIR)
                if os.path.commonpath([BASE_DIR, ruta]) == BASE_DIR
                else ruta
            )

            cur.execute(
                """
                INSERT INTO referencias_estado
                    (producto, etapa_estado, descripcion, archivo_local, imagen_base64, histograma_json)
                VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (producto, etapa, f"{producto} ({etapa}) - {archivo}", rel_path, b64, firma_json),
            )
            conteo_cat[clave] += 1
            total_insertados += 1

    conn.commit()
    cur.close()
    conn.close()
    print(f"Cargadas {total_insertados} imágenes de referencia en Neon. Resumen:", conteo_cat)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--carpeta", default=DEFAULT_REF_DIR)
    parser.add_argument("--limite", type=int, default=25)
    args = parser.parse_args()
    cargar_dataset(args.carpeta, limite_por_categoria=args.limite)