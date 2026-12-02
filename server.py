import threading
import time
from flask import Flask, jsonify, request, send_from_directory

try:
    import serial
except ImportError:
    serial = None

PUERTO = "COM7"
BAUDIOS = 9600

app = Flask(__name__, static_folder=".", static_url_path="")

_lock = threading.Lock()
_ser = None
estado = {
    "conectado": False,
    "mq3": 0,
    "mq135": 0,
    "puerta": 0,
}


def leer_serial():
    global _ser
    while True:
        if serial is None:
            time.sleep(2)
            continue
        try:
            with serial.Serial(PUERTO, BAUDIOS, timeout=1) as ser:
                with _lock:
                    _ser = ser
                    estado["conectado"] = True
                while True:
                    linea = ser.readline().decode("utf-8", errors="ignore").strip()
                    if not linea:
                        continue
                    for parte in linea.split(","):
                        if ":" in parte:
                            k, v = parte.split(":", 1)
                            k = k.strip().upper()
                            try:
                                val = int(v.strip())
                            except ValueError:
                                continue
                            with _lock:
                                if k == "MQ3":
                                    estado["mq3"] = val
                                elif k == "MQ135":
                                    estado["mq135"] = val
                                elif k == "PUERTA":
                                    estado["puerta"] = val
        except Exception:
            with _lock:
                _ser = None
                estado["conectado"] = False
            time.sleep(2)


threading.Thread(target=leer_serial, daemon=True).start()


@app.route("/")
def raiz():
    return send_from_directory(".", "index.html")


@app.route("/api/serial")
def api_serial():
    with _lock:
        return jsonify({"ok": True, **estado})


@app.route("/api/comando", methods=["POST"])
def api_comando():
    data = request.get_json(silent=True) or {}
    cmd = (data.get("comando") or "").strip()
    permitidos = {"1", "2", "A", "a", "F", "f", "M", "m", "D", "d", "V", "v", "B", "b"}
    if cmd not in permitidos:
        return jsonify({"ok": False, "mensaje": "Comando no permitido"}), 400

    with _lock:
        if _ser is not None and _ser.is_open:
            try:
                _ser.write((cmd.upper() + "\n").encode("utf-8"))
                return jsonify({"ok": True, "mensaje": f"Comando '{cmd.upper()}' enviado al Arduino"})
            except Exception as exc:
                return jsonify({"ok": False, "mensaje": f"Error al enviar: {exc}"}), 500

    return jsonify({"ok": True, "mensaje": f"Comando '{cmd.upper()}' listo (Arduino no conectado por Serial)"})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
