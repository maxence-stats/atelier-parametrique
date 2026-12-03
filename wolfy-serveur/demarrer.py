"""Demarre le serveur vocal de Wolfy.
Un petit service interne (127.0.0.1:8011, invisible du reseau) lui donne le Wolf Portfolio et les fiches these.
Les donnees sont relues toutes les 10 minutes et reprises a chaque nouvelle conversation."""
import json, os, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

W = Path(__file__).resolve().parent
S = W / "xiaozhi-esp32-server/main/xiaozhi-server"
sys.path.insert(0, str(W))
import fiches
import portefeuille

donnees = {"texte": "Données pas encore prêtes : dis-le, n'invente rien."}


def relire():
    morceaux = []
    for titre, f in (("PORTEFEUILLE", portefeuille.resume), ("FICHES THÈSE", fiches.pour_prompt)):
        try:
            morceaux.append(f"### {titre}\n{f()}")
        except Exception as e:
            print(titre, "indisponible :", type(e).__name__, e, flush=True)
            morceaux.append(f"### {titre}\nIndisponible pour le moment : dis-le, n'invente rien.")
    donnees["texte"] = "\n\n".join(morceaux)


def boucle():
    while True:
        time.sleep(600)
        relire()


class Service(BaseHTTPRequestHandler):
    def do_GET(self):
        b = json.dumps({"code": 0, "data": donnees["texte"]}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    relire()
    service = ThreadingHTTPServer(("127.0.0.1", 8011), Service)
    threading.Thread(target=service.serve_forever, daemon=True).start()
    threading.Thread(target=boucle, daemon=True).start()
    modele = (W / "prompt-wolfy-modele.txt").read_text(encoding="utf-8")
    (S / "data/prompt-wolfy.txt").write_text(modele, encoding="utf-8", newline="\n")
    env = {**os.environ, "PYTHONUTF8": "1", "PATH": str(W / "opus") + os.pathsep + os.environ["PATH"]}
    sys.exit(subprocess.call([sys.executable, "app.py"], cwd=S, env=env))
