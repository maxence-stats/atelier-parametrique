# Petite fenetre : maxence colle sa cle Gemini, elle est ecrite dans .config.yaml.
# La cle n'est ni affichee, ni envoyee, ni notee ailleurs.
import re, tkinter as tk
from pathlib import Path

CFG = Path(__file__).parent / "xiaozhi-esp32-server/main/xiaozhi-server/data/.config.yaml"

def valider(_=None):
    cle = champ.get().strip()
    if not re.fullmatch(r"[A-Za-z0-9_.\-]{30,200}", cle):
        info.config(text="Ce n'est pas la clé. Recopie-la dans Chrome, puis réessaie.", fg="#b00020")
        champ.delete(0, "end")
        return
    texte = CFG.read_text(encoding="utf-8")
    nouveau, n = re.subn(r"(?m)^(    api_key: ).*$", lambda m: m.group(1) + '"' + cle + '"', texte)
    if n != 1:
        info.config(text="Réglage introuvable : préviens Claude.", fg="#b00020")
        return
    CFG.write_text(nouveau, encoding="utf-8", newline="\n")
    champ.delete(0, "end"); champ.config(state="disabled"); bouton.config(state="disabled")
    info.config(text="C'est enregistré ! Tu peux fermer cette fenêtre.", fg="#0a7a2f")

f = tk.Tk(); f.title("Wolfy - clé Gemini"); f.attributes("-topmost", True)
tk.Label(f, text="Clique dans la case, fais Ctrl+V, puis Enregistrer", font=("Segoe UI", 14)).pack(padx=30, pady=(24, 10))
champ = tk.Entry(f, show="•", width=48, font=("Segoe UI", 13)); champ.pack(padx=30, pady=6)
bouton = tk.Button(f, text="Enregistrer", font=("Segoe UI", 13, "bold"), command=valider); bouton.pack(pady=10)
info = tk.Label(f, text="", font=("Segoe UI", 12)); info.pack(padx=30, pady=(0, 20))
champ.bind("<Return>", valider); champ.focus_force()
f.mainloop()
