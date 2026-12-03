"""Conclusions, dates et texte des fiches these (lecture seule)."""
import json, re, html
from pathlib import Path

APPLI = Path(r"C:\Users\Utilisateur\Desktop\App Wolf Analysis\data\mes-portefeuilles\fiches.json")
DOSSIER = Path(r"C:\Users\Utilisateur\Desktop\Wolf Academy\ANALYSE\FICHES THESE")
MAX = 6000

def texte_html(f):
    t = f.read_text(encoding="utf-8")
    t = re.sub(r"(?s)<(style|script|svg)\b.*?</\1>", " ", t)
    t = re.sub(r"<[^>]*>", " ", re.sub(r"(?i)</(div|p|li|h\d|tr|section|td)>", "\n", t))
    t = re.sub(r"[ \t\xa0\u202f]+", " ", html.unescape(t))
    lignes = [l.strip() for l in t.split("\n")]
    return "\n".join(l for l in lignes if l)

def fiches():
    items = list(json.load(open(APPLI, encoding="utf-8"))["items"].values())
    resumes, vus = [], set()
    for i in sorted(items, key=lambda i: i["date"], reverse=True):
        j, d = i.get("justes") or {}, i.get("decision") or {}
        dev = i.get("devise", "")
        resumes.append(f"- {i['entreprise']}, fiche du {i['date']} : {d.get('mot', '?')}. {d.get('texte', '')} "
                       f"Verdict de valorisation : {i.get('verdict')} (cours étudié {i.get('cours')} {dev}, "
                       f"prix justes {j.get('pess')} / {j.get('real')} / {j.get('opt')} {dev}).")
        vus.add(i["entreprise"])
    textes = []
    for f in sorted(DOSSIER.glob("*/Fiche these - *.html")):
        m = re.match(r"Fiche these - (.+) - (\d{4}-\d{2}-\d{2})\.html$", f.name)
        if m: textes.append((m[1], m[2], texte_html(f)))
    return resumes, textes

def pour_prompt():
    r, t = fiches()
    return "\n".join(["CONCLUSIONS ET DATES :"] + r + ["", "TEXTE DES FICHES :"] + [f"## {n} ({d})\n{x[:MAX]}" for n, d, x in t])

if __name__ == "__main__":
    r, t = fiches()
    print("\n".join(r)); print([(n, d, len(x)) for n, d, x in t]); print(t[0][2][:3500])
