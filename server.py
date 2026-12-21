#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Baraka — serveur local de démonstration (bibliothèque standard uniquement).

    python server.py            (port 8080 par défaut)
    python server.py --port 9000

Rôles :
  - sert les pages statiques du dossier (landing, don, tableau de bord, console) ;
  - expose /api/state (état partagé entre le téléphone du donateur et les tableaux de bord) ;
  - expose /config.js (URL publique des QR codes + configuration PUBLIQUE KkiaPay) ;
  - expose /api/kkiapay/init et /api/kkiapay/confirm : initialisation d'un paiement
    marketplace (compte principal Baraka, sous-compte de l'église, sous-compte de commission)
    puis vérification de la transaction auprès de l'API KkiaPay (sandbox par défaut).

Configuration KkiaPay (variables d'environnement ou fichier .env à la racine) :
    KKIAPAY_PUBLIC_KEY, KKIAPAY_PRIVATE_KEY, KKIAPAY_SECRET_KEY   (clés sandbox)
    KKIAPAY_SANDBOX=true|false                                     (true par défaut)
    KKIAPAY_MARKETPLACE_ID                                         (compte principal Baraka)
    KKIAPAY_COMMISSION_ACCOUNT                                     (sous-compte commission 0,75 %)
    KKIAPAY_SUBACCOUNTS={"saint-michel":"...", ...}                (sous-comptes des églises)
    KKIAPAY_SPLIT_ENDPOINT                                         (facultatif : endpoint de split marketplace)
    KKIAPAY_API_BASE, KKIAPAY_WIDGET_URL                           (surcharges facultatives)
    BARAKA_COMMISSION_RATE=0.0075

Sans clés KkiaPay, le site fonctionne en mode démonstration : le paiement est simulé
côté navigateur et la répartition 99,25 % / 0,75 % est enregistrée localement.
"""
import argparse
import json
import math
import os
import re
import secrets
import socket
import threading
import time
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "data")
STATE_FILE = os.path.join(DATA_DIR, "state.json")
SUBACCOUNTS_FILE = os.path.join(DATA_DIR, "subaccounts.json")
LOCK = threading.Lock()
PUBLIC_BASE = ""

DEFAULT_RATE = 0.0075
DEFAULT_MARKETPLACE_ID = "BARAKA-MARKETPLACE"
DEFAULT_COMMISSION_ACCOUNT = "BARAKA-COMMISSION"
DEFAULT_SUBACCOUNTS = {
    "saint-michel": "BARAKA-SUB-SAINT-MICHEL",
    "mosquee-centrale": "BARAKA-SUB-MOSQUEE-CENTRALE",
    "bethel": "BARAKA-SUB-BETHEL",
    "sainte-cecile": "BARAKA-SUB-SAINTE-CECILE",
    "oshoffa": "BARAKA-SUB-OSHOFFA",
}
PENDING = {}          # ref -> {eglise, montant, commission, net, ts, ...}
PENDING_TTL = 45 * 60
REF_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,59}$")


# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
def load_dotenv(path=None):
    """Charge un fichier .env simple (KEY=VALUE) sans écraser l'environnement existant."""
    path = path or os.path.join(ROOT, ".env")
    if not os.path.isfile(path):
        return
    try:
        with open(path, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[7:]
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except OSError:
        pass


def env_bool(name, default=False):
    val = os.environ.get(name)
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on", "oui")


def commission_rate():
    try:
        r = float(os.environ.get("BARAKA_COMMISSION_RATE", "") or DEFAULT_RATE)
        return r if 0 <= r < 0.5 else DEFAULT_RATE
    except ValueError:
        return DEFAULT_RATE


def compute_split(montant, rate):
    """Même arrondi que le navigateur (Math.round) : demi-valeur vers le haut, en FCFA entiers."""
    montant = max(0, int(montant))
    commission = int(math.floor(montant * rate + 0.5))
    commission = min(commission, montant)
    return {"montant": montant, "commission": commission, "net": montant - commission}


def load_accounts():
    """Comptes marketplace : compte principal, sous-compte commission, sous-comptes des églises."""
    accounts = dict(DEFAULT_SUBACCOUNTS)
    source = "default"
    if os.path.isfile(SUBACCOUNTS_FILE):
        try:
            with open(SUBACCOUNTS_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict):
                egl = data.get("eglises")
                if isinstance(egl, dict):
                    for k, v in egl.items():
                        if isinstance(k, str) and isinstance(v, str) and k and v:
                            accounts[k] = v.strip()
                    source = "file"
        except Exception:
            pass
    raw = os.environ.get("KKIAPAY_SUBACCOUNTS", "").strip()
    if raw:
        try:
            egl = json.loads(raw)
            if isinstance(egl, dict):
                for k, v in egl.items():
                    if isinstance(k, str) and isinstance(v, str) and k and v:
                        accounts[k] = v.strip()
                source = "env"
        except Exception:
            pass
    return {
        "marketplace": (os.environ.get("KKIAPAY_MARKETPLACE_ID", "").strip() or DEFAULT_MARKETPLACE_ID),
        "commission": (os.environ.get("KKIAPAY_COMMISSION_ACCOUNT", "").strip() or DEFAULT_COMMISSION_ACCOUNT),
        "eglises": accounts,
        "source": source,
    }


def kkia_config():
    pub = os.environ.get("KKIAPAY_PUBLIC_KEY", "").strip()
    priv = os.environ.get("KKIAPAY_PRIVATE_KEY", "").strip()
    secret = os.environ.get("KKIAPAY_SECRET_KEY", "").strip()
    sandbox = env_bool("KKIAPAY_SANDBOX", True)
    accounts = load_accounts()
    api_base = (os.environ.get("KKIAPAY_API_BASE", "").strip()
                or ("https://api-sandbox.kkiapay.me" if sandbox else "https://api.kkiapay.me"))
    widget_url = os.environ.get("KKIAPAY_WIDGET_URL", "").strip() or "https://cdn.kkiapay.me/k.js"
    return {
        "enabled": bool(pub and priv and secret),
        "sandbox": sandbox,
        "publicKey": pub,
        "privateKey": priv,
        "secretKey": secret,
        "apiBase": api_base.rstrip("/"),
        "widgetUrl": widget_url,
        "splitEndpoint": os.environ.get("KKIAPAY_SPLIT_ENDPOINT", "").strip(),
        "commissionRate": commission_rate(),
        "marketplaceId": accounts["marketplace"],
        "commissionAccount": accounts["commission"],
        "subAccounts": accounts["eglises"],
        "accountsSource": accounts["source"],
    }


def public_config():
    cfg = kkia_config()
    return {
        "publicBaseUrl": PUBLIC_BASE,
        "kkiapay": {
            "enabled": cfg["enabled"],
            "sandbox": cfg["sandbox"],
            "publicKey": cfg["publicKey"] if cfg["enabled"] else "",
            "commissionRate": cfg["commissionRate"],
            "widgetUrl": cfg["widgetUrl"],
            "marketplaceId": cfg["marketplaceId"],
            "commissionAccount": cfg["commissionAccount"],
            "subAccounts": cfg["subAccounts"],
            "accountsSource": cfg["accountsSource"],
            "splitEndpoint": bool(cfg["splitEndpoint"]),
        },
    }


# ---------------------------------------------------------------------------
# Appels HTTP vers KkiaPay (urllib, sans dépendance)
# ---------------------------------------------------------------------------
def _maybe_json(raw):
    try:
        return json.loads(raw)
    except Exception:
        return None


def http_json(method, url, payload=None, headers=None, timeout=20):
    hdrs = {"Accept": "application/json", "User-Agent": "Baraka/1.0"}
    if headers:
        hdrs.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", "replace")
            return resp.status, (_maybe_json(raw) if raw else {})
    except urllib.error.HTTPError as e:
        try:
            raw = e.read().decode("utf-8", "replace")
        except Exception:
            raw = ""
        return e.code, (_maybe_json(raw) if raw else {"error": raw[:300]})
    except Exception as e:  # URLError, timeout…
        raise RuntimeError("KkiaPay injoignable : %s" % e)


def _kkia_headers(cfg):
    return {
        "X-SECRET-KEY": cfg["secretKey"],
        "X-API-KEY": cfg["publicKey"],
        "X-PRIVATE-KEY": cfg["privateKey"],
    }


def _is_success_status(body):
    if not isinstance(body, dict):
        return False
    st = str(body.get("status", "")).strip().upper()
    if st in ("SUCCESS", "SUCCEEDED", "OK", "COMPLETED", "PAID", "VALIDE", "VALIDÉ"):
        return True
    return body.get("success") is True


# ---------------------------------------------------------------------------
# Serveur HTTP
# ---------------------------------------------------------------------------
def lan_ip():
    """Meilleure adresse IP locale pour être scannée depuis un téléphone du même Wi-Fi."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.4)
        try:
            s.connect(("10.255.255.255", 1))
            ip = s.getsockname()[0]
        finally:
            s.close()
        if ip and not ip.startswith("127."):
            return ip
    except OSError:
        pass
    try:
        return socket.gethostbyname(socket.gethostname())
    except OSError:
        return "127.0.0.1"


class BarakaHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, fmt, *args):
        # On garde le journal lisible : on n'affiche pas les sondages /api/state
        try:
            if args and "/api/state" in str(args[0]):
                return
        except Exception:
            pass
        super().log_message(fmt, *args)

    def end_headers(self):
        path = urlparse(self.path).path
        if path.startswith("/api/") or path == "/config.js":
            self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    # ----- réponses -----
    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _send_bytes(self, code, ctype, body):
        try:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def _read_json(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
            raw = self.rfile.read(length) if length else b""
            data = json.loads(raw.decode("utf-8"))
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    # ----- GET -----
    def do_GET(self):
        path = urlparse(self.path).path

        if path == "/api/state":
            with LOCK:
                if os.path.exists(STATE_FILE):
                    try:
                        with open(STATE_FILE, "r", encoding="utf-8") as f:
                            data = json.load(f)
                        # ancien format (reversements manuels) → le client repart du jeu de démo v2
                        if not isinstance(data, dict) or (data.get("version") or 1) < 2:
                            return self._json(200, None)
                        return self._json(200, data)
                    except Exception:
                        return self._json(200, None)
                return self._json(200, None)

        if path == "/config.js":
            body = ("/* généré par server.py */\nwindow.BARAKA_CONFIG = %s;\n"
                    % json.dumps(public_config(), ensure_ascii=False)).encode("utf-8")
            return self._send_bytes(200, "application/javascript; charset=utf-8", body)

        if path == "/api/kkiapay/config":
            return self._json(200, public_config()["kkiapay"])

        # URL courte à partager : /eglise/saint-michel -> /don.html?eglise=saint-michel
        if path.startswith("/eglise/"):
            slug = unquote(path[len("/eglise/"):]).strip("/")
            if slug:
                self.send_response(302)
                self.send_header("Location", "/don.html?eglise=" + slug)
                self.end_headers()
                return

        return super().do_GET()

    # ----- POST -----
    def do_POST(self):
        path = urlparse(self.path).path

        if path == "/api/state":
            data = self._read_json()
            if data is None or not isinstance(data.get("eglises"), list):
                return self._json(400, {"ok": False, "error": "État invalide"})
            with LOCK:
                os.makedirs(DATA_DIR, exist_ok=True)
                tmp = STATE_FILE + ".tmp"
                with open(tmp, "w", encoding="utf-8") as f:
                    json.dump(data, f, ensure_ascii=False)
                os.replace(tmp, STATE_FILE)
            return self._json(200, {"ok": True})

        if path == "/api/reset":
            with LOCK:
                try:
                    os.remove(STATE_FILE)
                except FileNotFoundError:
                    pass
                PENDING.clear()
            return self._json(200, {"ok": True})

        if path == "/api/kkiapay/init":
            return self._kkiapay_init()

        if path == "/api/kkiapay/confirm":
            return self._kkiapay_confirm()

        return self._json(404, {"ok": False, "error": "Route inconnue"})

    # ----- KkiaPay Marketplace : initialisation d'un paiement -----
    def _kkiapay_init(self):
        cfg = kkia_config()
        if not cfg["enabled"]:
            return self._json(400, {
                "ok": False, "mode": "demo",
                "error": "KkiaPay n'est pas configuré : renseignez KKIAPAY_PUBLIC_KEY, KKIAPAY_PRIVATE_KEY et KKIAPAY_SECRET_KEY (voir .env.example)."
            })
        body = self._read_json()
        if body is None:
            return self._json(400, {"ok": False, "error": "JSON invalide"})
        slug = str(body.get("eglise") or "").strip()
        if not SLUG_RE.match(slug):
            return self._json(400, {"ok": False, "error": "Lieu de culte invalide"})
        try:
            montant = int(round(float(body.get("montant") or 0)))
        except (TypeError, ValueError):
            montant = 0
        if montant < 100 or montant > 10000000:
            return self._json(400, {"ok": False, "error": "Montant invalide (entre 100 et 10 000 000 FCFA)"})

        rate = cfg["commissionRate"]
        parts = compute_split(montant, rate)
        montant, commission, net = parts["montant"], parts["commission"], parts["net"]

        church_account = cfg["subAccounts"].get(slug) or ("BARAKA-SUB-" + slug.upper())
        commission_account = cfg["commissionAccount"]
        now = time.time()
        # nettoyage des paiements en attente expirés
        for k in [k for k, v in PENDING.items() if now - v["ts"] > PENDING_TTL]:
            PENDING.pop(k, None)

        ref = "BRK-" + secrets.token_hex(4).upper()
        data_meta = json.dumps({
            "baraka": True, "ref": ref, "eglise": slug,
            "split": [
                {"role": "church", "account": church_account, "amount": net},
                {"role": "commission", "account": commission_account, "amount": commission},
            ],
        }, separators=(",", ":"), ensure_ascii=False)

        with LOCK:
            PENDING[ref] = {
                "ref": ref, "eglise": slug, "montant": montant, "commission": commission,
                "net": net, "taux": rate, "ts": now, "data": data_meta,
                "churchAccount": church_account, "commissionAccount": commission_account,
            }

        split = {
            "taux": rate, "montant": montant, "commission": commission, "net": net,
            "tauxEglise": 1 - rate,
            "compteEglise": church_account, "compteCommission": commission_account,
            "marketplace": cfg["marketplaceId"],
            "transport": "api" if cfg["splitEndpoint"] else "marketplace",
        }
        return self._json(200, {
            "ok": True, "mode": "kkiapay", "sandbox": cfg["sandbox"], "ref": ref, "split": split,
            "widget": {
                "amount": montant,
                "key": cfg["publicKey"],
                "sandbox": cfg["sandbox"],
                "data": data_meta,
                "partnerId": cfg["marketplaceId"],
            },
        })

    # ----- KkiaPay Marketplace : vérification + confirmation -----
    def _kkiapay_confirm(self):
        cfg = kkia_config()
        if not cfg["enabled"]:
            return self._json(400, {"ok": False, "error": "KkiaPay n'est pas configuré."})
        body = self._read_json()
        if body is None:
            return self._json(400, {"ok": False, "error": "JSON invalide"})
        ref = str(body.get("ref") or "").strip()
        txid = str(body.get("transactionId") or "").strip()
        if not REF_RE.match(ref) or not txid or len(txid) > 128:
            return self._json(400, {"ok": False, "error": "Référence ou transaction invalide"})
        with LOCK:
            pending = PENDING.get(ref)
        if not pending:
            return self._json(404, {"ok": False, "error": "Paiement inconnu ou expiré. Relancez le paiement."})
        if time.time() - pending["ts"] > PENDING_TTL:
            with LOCK:
                PENDING.pop(ref, None)
            return self._json(410, {"ok": False, "error": "Paiement expiré. Relancez le paiement."})

        # 1) Vérification de la transaction auprès de l'API KkiaPay (sandbox ou production)
        try:
            code, verified = http_json(
                "POST", cfg["apiBase"] + "/api/v1/transactions/status",
                {"transactionId": txid}, _kkia_headers(cfg))
        except RuntimeError as e:
            return self._json(502, {"ok": False, "error": str(e)})
        if code != 200 or not isinstance(verified, dict):
            reason = ""
            if isinstance(verified, dict):
                reason = str(verified.get("reason") or verified.get("message") or verified.get("error") or "")
            return self._json(402, {"ok": False, "error": "Transaction non vérifiée par KkiaPay" + (" : " + reason if reason else "")})
        if not _is_success_status(verified):
            return self._json(402, {
                "ok": False,
                "error": "Paiement non abouti (statut KkiaPay : %s)" % (verified.get("status") or "inconnu")
            })
        paid = verified.get("amount")
        if paid is not None:
            try:
                if int(round(float(paid))) != int(pending["montant"]):
                    return self._json(400, {"ok": False, "error": "Le montant vérifié ne correspond pas au don."})
            except (TypeError, ValueError):
                pass

        # 2) Répartition marketplace : si un endpoint de split est configuré, on l'exécute ;
        #    sinon la répartition est portée par le compte marketplace (données du widget + comptes KkiaPay).
        split = {
            "taux": pending["taux"], "montant": pending["montant"],
            "commission": pending["commission"], "net": pending["net"],
            "tauxEglise": 1 - pending["taux"],
            "compteEglise": pending["churchAccount"], "compteCommission": pending["commissionAccount"],
            "marketplace": cfg["marketplaceId"],
            "transport": "marketplace",
            "statut": "Versé automatiquement",
        }
        if cfg["splitEndpoint"]:
            payload = {
                "marketplaceId": cfg["marketplaceId"],
                "reference": ref,
                "transactionId": txid,
                "amount": pending["montant"],
                "currency": "XOF",
                "splits": [
                    {"accountId": pending["churchAccount"], "role": "church", "amount": pending["net"]},
                    {"accountId": pending["commissionAccount"], "role": "commission", "amount": pending["commission"]},
                ],
            }
            try:
                scode, sbody = http_json("POST", cfg["splitEndpoint"], payload, _kkia_headers(cfg))
            except RuntimeError as e:
                return self._json(502, {"ok": False, "error": str(e)})
            if scode < 200 or scode >= 300:
                msg = ""
                if isinstance(sbody, dict):
                    msg = str(sbody.get("reason") or sbody.get("message") or sbody.get("error") or "")
                return self._json(502, {"ok": False, "error": "Répartition marketplace refusée" + (" : " + msg if msg else "")})
            split["transport"] = "api"

        with LOCK:
            PENDING.pop(ref, None)

        safe_tx = {k: verified.get(k) for k in ("transactionId", "status", "amount", "paymentMethod", "partnerId", "date", "reason") if k in verified}
        return self._json(200, {
            "ok": True, "mode": "kkiapay", "sandbox": cfg["sandbox"], "ref": ref,
            "transactionId": txid, "statut": str(verified.get("status") or "SUCCESS").upper(),
            "split": split, "transaction": safe_tx,
        })


def main():
    global PUBLIC_BASE
    load_dotenv()
    parser = argparse.ArgumentParser(description="Baraka — serveur local de démonstration")
    parser.add_argument("--port", type=int, default=8080, help="port d'écoute (8080 par défaut)")
    parser.add_argument("--host", default="0.0.0.0", help="interface d'écoute (0.0.0.0 pour être accessible sur le réseau local)")
    parser.add_argument("--public-url", default="", help="URL publique à encoder dans les QR codes (ex. https://dons.exemple.org/)")
    args = parser.parse_args()

    ip = lan_ip()
    host_for_url = "localhost" if ip.startswith("127.") else ip
    PUBLIC_BASE = (args.public_url.rstrip("/") + "/") if args.public_url else "http://%s:%d/" % (host_for_url, args.port)
    cfg = kkia_config()

    server = ThreadingHTTPServer((args.host, args.port), BarakaHandler)
    print("")
    print("  Baraka — serveur de démonstration démarré")
    print("  ------------------------------------------------")
    print("  Sur cet ordinateur :  http://localhost:%d/" % args.port)
    if host_for_url != "localhost":
        print("  Depuis un téléphone : http://%s:%d/  (même réseau Wi-Fi)" % (host_for_url, args.port))
    print("  URL encodée dans les QR codes : %s" % PUBLIC_BASE)
    print("  Les dons sont enregistrés dans : %s" % STATE_FILE)
    if cfg["enabled"]:
        print("  KkiaPay : %s — compte principal %s, commission %s (%s)"
              % ("SANDBOX" if cfg["sandbox"] else "PRODUCTION", cfg["marketplaceId"],
                 cfg["commissionAccount"], "0,75 %" if abs(cfg["commissionRate"] - DEFAULT_RATE) < 1e-9 else ("%g %%" % (cfg["commissionRate"] * 100))))
        print("  Sous-comptes : %s (%s)" % (", ".join("%s=%s" % kv for kv in sorted(cfg["subAccounts"].items())), cfg["accountsSource"]))
    else:
        print("  KkiaPay : mode démonstration (paiement simulé) — ajoutez vos clés sandbox dans .env")
    print("  Ctrl+C pour arrêter.")
    print("")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n  Serveur arrêté.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
