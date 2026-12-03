"""Resume en francais du Wolf Portfolio (public), avec le calcul de l'appli Wolf Analysis.
Lecture seule du fichier publie par l'appli. Le PEA et le CTO ne sont jamais lus."""
import json, calendar, urllib.request
from bisect import bisect_right
from datetime import date, datetime, timedelta, timezone

SOURCE = r"C:\Users\Utilisateur\Desktop\App Wolf Analysis\data\mes-portefeuilles\publication-auto\portefeuille-wolf.json"
D = date.fromisoformat

def fr(x, n=1): return f"{x:,.{n}f}".replace(",", " ").replace(".", ",")
def pct(x): return ("+" if x >= 0 else "") + fr(x * 100) + " %"

def scanner(tickers):
    """Derniers cours TradingView : {ticker: (cours, variation % depuis la cloture precedente, devise, date de seance)}."""
    corps = json.dumps({"symbols": {"tickers": tickers}, "columns": ["close", "change", "currency", "time"]}).encode()
    q = urllib.request.Request("https://scanner.tradingview.com/global/scan", corps, {"Content-Type": "application/json"})
    with urllib.request.urlopen(q, timeout=6) as r: rep = json.load(r)
    return {x["s"]: (x["d"][0], x["d"][1], x["d"][2], datetime.fromtimestamp(x["d"][3], timezone.utc).date()) for x in rep["data"]}

def resume(source=SOURCE):
    j = json.load(open(source, encoding="utf-8"))
    d, w = j["D"], j["D"]["accounts"]["wolf"]
    if not w.get("public"): raise ValueError("compte non public")
    ser = {}
    for s, h in j["hist"].items():
        pts = sorted((datetime.fromtimestamp(b[0], timezone.utc).date(), b[1]) for b in h["bars"] if isinstance(b[1], (int, float)))
        ser[s] = (h.get("ccy"), [p[0] for p in pts], [p[1] for p in pts])
    def at(s, jour):
        if s not in ser: return None
        k = bisect_right(ser[s][1], jour) - 1
        return ser[s][2][k] if k >= 0 else None
    def eur(s, jour):
        px = at(s, jour)
        if px is None: return None
        c = ser[s][0] or "EUR"
        if c.upper() in ("GBX", "GBP_PENCE") or c == "GBp": px, c = px / 100, "GBP"
        if c.upper() == "EUR": return px
        fx = at("FX_IDC:EUR" + c.upper(), jour)
        return px / fx if fx else None
    ordre = {"INIT": 0, "DEPOT": 1, "ATTRIB": 2, "BUY": 3, "SELL": 4, "DIV": 5, "FRAIS": 6, "RETRAIT": 7}
    ops = sorted((o for o in w["ops"] if not o.get("void")), key=lambda o: (o["date"], ordre.get(o["type"], 9), str(o.get("createdAt") or ""), str(o["id"])))
    connus = {"DEPOT", "RETRAIT", "FRAIS", "BUY", "SELL", "DIV", "ATTRIB"}
    if {o["type"] for o in ops} - connus: raise ValueError("type d'operation non gere")
    def rejoue(jour):
        cash, pos = 0.0, {}
        for o in ops:
            if D(o["date"]) > jour: break
            t, e = o["type"], o.get("eur") or 0
            cash += e if t != "ATTRIB" else 0
            if t in ("BUY", "ATTRIB", "SELL"):
                p = pos.setdefault(o["symbol"], [0.0, 0.0])
                if t == "SELL":
                    part = min(o["qty"], p[0]) / p[0] if p[0] > 1e-9 else 1
                    p[1] -= p[1] * part; p[0] -= min(o["qty"], p[0])
                else: p[0] += o.get("qty") or 0; p[1] += -e if t == "BUY" else 0
        return cash, {s: p for s, p in pos.items() if p[0] >= 1e-7}
    def valeur(jour):
        cash, pos = rejoue(jour); v = cash
        for s, p in pos.items():
            x = eur(s, jour)
            if x is None: raise ValueError("cours manquant " + s)
            v += p[0] * x
        return v
    flux = [(D(o["date"]), o.get("eur") or 0) for o in ops if o["type"] in ("DEPOT", "RETRAIT")]
    maj = datetime.fromisoformat(j["at"].replace("Z", "+00:00")).date()
    debut = D(ops[0]["date"]) - timedelta(1)
    def fin(x): return x.replace(day=calendar.monthrange(x.year, x.month)[1])
    bornes, m = [debut], fin(debut)
    if m == debut: m = fin(debut + timedelta(1))
    while m < maj: bornes.append(m); m = fin(m + timedelta(1))
    bornes.append(maj)
    perf = cac = spx = 1.0; v0 = 0.0; mois = None
    for a, b in zip(bornes, bornes[1:]):
        v1 = valeur(b); n = max(1, (b - a).days)
        f = [(x, e) for x, e in flux if a < x <= b]
        F = sum(e for _, e in f); P = v0 + sum(e * min(1, ((b - x).days + 1) / n) for x, e in f)
        r = (v1 - v0 - F) / P if abs(P) > 1e-6 else 0
        rc = at(d["config"].get("cac", "EURONEXT:PX1"), b) / at(d["config"].get("cac", "EURONEXT:PX1"), a) - 1
        sp = d["config"].get("spx", "SP:SPX"); e = "FX_IDC:EURUSD"
        rs = (at(sp, b) / at(e, b)) / (at(sp, a) / at(e, a)) - 1
        perf *= 1 + r; cac *= 1 + rc; spx *= 1 + rs; v0 = v1; mois = (r, rc, rs)
    cash, pos = rejoue(maj)
    L = [f"Wolf Portfolio (public), chiffres du {maj:%d/%m/%Y}, début le {ops[0]['date']}.",
         f"Valeur : {fr(v0, 0)} euros, dont liquidités {fr(cash, 0)} euros. Argent versé net : {fr(sum(e for _, e in flux), 0)} euros.",
         f"Performance depuis le début : {pct(perf-1)} (CAC 40 : {pct(cac-1)} ; S&P 500 en euros : {pct(spx-1)}).",
         f"Performance du mois en cours : {pct(mois[0])} (CAC 40 : {pct(mois[1])} ; S&P 500 en euros : {pct(mois[2])}).",
         "Positions (poids, gain ou perte latent) :"]
    for s, p in sorted(pos.items(), key=lambda x: -x[1][0] * eur(x[0], maj)):
        v = p[0] * eur(s, maj)
        L.append(f"- {d['symbols'].get(s, {}).get('nom', s)} : {fr(v / v0 * 100)} % du portefeuille, {pct(v / p[1] - 1) if p[1] > 0 else 'n/a'}")
    nom = lambda s: d["symbols"].get(s, {}).get("nom", s)
    ref, sp5 = d["config"].get("cac", "EURONEXT:PX1"), d["config"].get("spx", "SP:SPX")
    seance = None
    try:
        dev = {s: (ser[s][0] or "EUR").upper() for s in pos}
        if set(dev.values()) - {"EUR", "USD", "CAD"}: raise ValueError("devise non geree")
        fxs = sorted({"FX_IDC:EUR" + c for c in dev.values() if c != "EUR"})
        c = scanner(sorted(pos) + fxs + [ref, sp5])
        seance = max(c[s][3] for s in pos)
        vieux = [nom(s) for s in pos if c[s][3] < seance]
        av = ap = cash; detail = []
        for s, q in pos.items():
            px, var = c[s][0], (c[s][1] if c[s][3] == seance else 0)
            v = q[0] * px / (1 if dev[s] == "EUR" else c["FX_IDC:EUR" + dev[s]][0])
            ap += v; av += v / (1 + var / 100); detail.append((var, nom(s)))
        L += ["", f"DERNIÈRE SÉANCE, celle du {seance:%d/%m/%Y} (cours TradingView relevés le {datetime.now():%d/%m/%Y à %H:%M}) :",
              f"Wolf Portfolio : {pct(ap / av - 1)}, soit {fr(ap - av, 0)} euros, hors effet de change. Valeur : {fr(ap, 0)} euros. CAC 40 : {pct(c[ref][1] / 100)} ; S&P 500 : {pct(c[sp5][1] / 100)}.",
              "Par action : " + " ; ".join(f"{n} {pct(x / 100)}" for x, n in sorted(detail, reverse=True)) + "."]
        if vieux: L.append("Pas de cotation ce jour-là, comptées à 0 : " + ", ".join(vieux) + ".")
        if any(D(o["date"]) >= seance and o["type"] in ("BUY", "SELL") for o in ops): L.append("Un achat ou une vente a eu lieu ce jour-là : variation approximative.")
    except Exception as e:
        L += ["", f"DERNIÈRE SÉANCE : cours en direct indisponibles ({type(e).__name__})."]
    jours = [x for x in ser[ref][1] if x < (seance or maj)]
    if len(jours) > 1:
        a, b = jours[-2], jours[-1]
        r = (valeur(b) - sum(e for x, e in flux if x == b)) / valeur(a) - 1
        L += ["", f"SÉANCE PRÉCÉDENTE, celle du {b:%d/%m/%Y} : Wolf Portfolio {pct(r)} (en euros), CAC 40 {pct(at(ref, b) / at(ref, a) - 1)}."]
    return "\n".join(L)

if __name__ == "__main__": print(resume())
