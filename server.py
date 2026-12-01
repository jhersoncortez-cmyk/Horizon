import os
import subprocess
import sys
import psycopg2
from psycopg2.extras import RealDictCursor
from flask import Flask, jsonify, request
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

DATABASE_URL = os.environ.get("DATABASE_URL", "")

ULTIMA_DETECCION = {
    "producto": "platano",
    "confianza": 88.5,
    "estado": "optimo",
    "similitud_bd": 84.0,
    "mq3": 190.0,
    "mq135": 270.0,
    "precio_sugerido": None,
    "imagen_base64": None,
}


def get_db_connection():
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL no está configurada.")
    sslmode = (
        "disable"
        if ("localhost" in DATABASE_URL or "127.0.0.1" in DATABASE_URL)
        else "require"
    )
    return psycopg2.connect(DATABASE_URL, sslmode=sslmode)


@app.route("/api/health", methods=["GET"])
def health():
    try:
        conn = get_db_connection()
        cur = conn.cursor()
        cur.execute("SELECT 1;")
        cur.close()
        conn.close()
        return jsonify({"ok": True, "db": "conectada"}), 200
    except Exception as e:
        return jsonify({"ok": False, "db": "sin_conexion", "detalle": str(e)}), 500


@app.route("/api/escanear", methods=["POST"])
def solicitar_escaneo():
    esp_ip = os.environ.get("ESP32_IP", "").strip()
    puerto = os.environ.get("PUERTO_SERIAL", "").strip()
    foto = os.environ.get("FOTO_PRUEBA", "").strip()

    if esp_ip or foto:
        puente_path = os.path.join(
            os.path.dirname(os.path.abspath(__file__)), "puente_vision_sensores.py"
        )
        cmd = [sys.executable, puente_path]
        if esp_ip:
            cmd += ["--esp-ip", esp_ip]
        elif foto:
            cmd += ["--foto", foto]
        if puerto:
            cmd += ["--puerto", puerto]
        try:
            subprocess.run(cmd, check=False, timeout=15)
        except Exception:
            pass

    return jsonify(ULTIMA_DETECCION), 200


@app.route("/api/deteccion/actual", methods=["GET", "POST"])
def deteccion_actual():
    global ULTIMA_DETECCION
    if request.method == "POST":
        data = request.get_json(silent=True) or {}
        ULTIMA_DETECCION = {**ULTIMA_DETECCION, **data}
        return jsonify({"ok": True, "deteccion": ULTIMA_DETECCION}), 200
    return jsonify(ULTIMA_DETECCION), 200


@app.route("/api/lotes", methods=["GET", "POST"])
def lotes():
    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)

    if request.method == "GET":
        cur.execute("SELECT * FROM lotes_productos ORDER BY id DESC LIMIT 50;")
        rows = cur.fetchall()
        cur.close()
        conn.close()
        return jsonify(rows), 200

    data = request.get_json(silent=True) or {}
    producto = data.get("producto", "platano")
    modalidad_venta = data.get("modalidad_venta", "kilo")
    costo_lote = float(data.get("costo_lote", 0))
    cantidad_kg = float(data.get("cantidad_kg", 1)) or 1.0
    costo_unitario = float(
        data.get("costo_unitario") or round(costo_lote / cantidad_kg, 2)
    )
    precio_venta = float(data.get("precio_venta", costo_unitario * 1.3))
    estado_calidad = data.get("estado_calidad", "optimo")
    factor_precio = {
        "verde": 0.9,
        "optimo": 1.0,
        "maduro_promo": 0.75,
        "descomposicion": 0.4,
    }.get(estado_calidad, 1.0)
    precio_sugerido = float(
        data.get("precio_sugerido") or round(precio_venta * factor_precio, 2)
    )

    cur.execute(
        """
        INSERT INTO lotes_productos (
            producto, modalidad_venta, costo_lote, cantidad_kg, costo_unitario,
            precio_venta, precio_sugerido, estado_calidad, etileno_ppm, mq3_valor,
            producto_detectado, confianza_ia, similitud_bd, imagen_url, imagen_base64
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING *;
        """,
        (
            producto,
            modalidad_venta,
            costo_lote,
            cantidad_kg,
            costo_unitario,
            precio_venta,
            precio_sugerido,
            estado_calidad,
            float(data.get("etileno_ppm", data.get("mq135", 0))),
            float(data.get("mq3_valor", data.get("mq3", 0))),
            data.get("producto_detectado", producto),
            data.get("confianza_ia", data.get("confianza")),
            data.get("similitud_bd"),
            data.get("imagen_url"),
            data.get("imagen_base64"),
        ),
    )
    creado = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()
    return jsonify(creado), 201


@app.route("/api/lotes/<int:lote_id>/precio", methods=["PATCH", "PUT"])
def actualizar_precio_lote(lote_id):
    data = request.get_json(silent=True) or {}
    nuevo_precio = data.get("precio_venta")
    nuevo_sugerido = data.get("precio_sugerido")

    conn = get_db_connection()
    cur = conn.cursor(cursor_factory=RealDictCursor)
    cur.execute(
        """
        UPDATE lotes_productos
        SET
            precio_venta = COALESCE(%s, precio_venta),
            precio_sugerido = COALESCE(%s, precio_sugerido)
        WHERE id = %s
        RETURNING *;
        """,
        (nuevo_precio, nuevo_sugerido, lote_id),
    )
    actualizado = cur.fetchone()
    conn.commit()
    cur.close()
    conn.close()

    if not actualizado:
        return jsonify({"error": "Lote no encontrado"}), 404
    return jsonify(actualizado), 200


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=True)