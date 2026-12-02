import threading
import time
from flask import Flask, jsonify, send_from_directory

try:
    import serial
except ImportError:
    serial = None

PUERTO = "COM7"
BAUDIOS = 9600  # Coincide con Serial.begin(9600) de tu Arduino UNO

app = Flask(__name__, static_folder=".", static_url_path="")

estado = {
    "conectado": False,
    "mq3": 0,
    "mq135": 0,
    "puerta": 0,
}


def leer_serial():
    while True:
        if serial is None:
            time.sleep(2)
            continue
        try:
            with serial.Serial(PUERTO, BAUDIOS, timeout=1) as ser:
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
                            if k == "MQ3":
                                estado["mq3"] = val
                            elif k == "MQ135":
                                estado["mq135"] = val
                            elif k == "PUERTA":
                                estado["puerta"] = val
        except Exception:
            estado["conectado"] = False
            time.sleep(2)


threading.Thread(target=leer_serial, daemon=True).start()


@app.route("/")
def raiz():
    return send_from_directory(".", "index.html")


@app.route("/api/serial")
def api_serial():
    return jsonify({"ok": True, **estado})


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
