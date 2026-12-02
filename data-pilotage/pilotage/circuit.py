"""Passations locales et revue déterministe autour du pipeline MEGA."""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from . import VERSION
from .__main__ import configuration, run, write_json
from .history import canonical
from .ingest import InputError, digest, file_bytes, iso_day, period

LEAD = "capella-lead-data"
ANALYST = "capella-data-analyst-be"
REVIEWER = "capella-data-reviewer"
FILES = ("configuration", "fournisseur", "crm", "aaf", "encaissements", "historique")
OUTPUTS = ("recap-centres.json", "commissions.json", "ecarts.json", "journal.json", "rapport.json")
VALID = "validé"
REWORK = "corrections requises"
BLOCKED = "bloqué faute de preuve"
CONTRADICTIONS = {"statut_contradictoire", "centre_contradictoire", "reference_financiere_ambigue"}
MISSING_RULES = {"regle_commission_absente", "bareme_manquant"}


def load_json(path):
    return json.loads(file_bytes(path))


def ticket(path):
    value = load_json(path)
    if not isinstance(value, dict):
        raise InputError("ticket_invalide")
    keys = {"ticket", "source", "periode", "centres", "date_observation", "livraison",
            "version_bareme", "resultat_attendu"}
    if (set(value) != keys or value["source"] != "MEGA" or not period(value["periode"])
            or not iso_day(value["date_observation"]) or not isinstance(value["centres"], list)
            or not value["centres"] or any(not isinstance(centre, str) for centre in value["centres"])
            or len(set(value["centres"])) != len(value["centres"])
            or any(not isinstance(value[k], str) or not value[k].strip()
                   for k in ("ticket", "livraison", "version_bareme", "resultat_attendu"))):
        raise InputError("ticket_invalide")
    return value


def fingerprint(value):
    return digest(canonical(value).encode("utf-8"))


def context(args, spec, scratch):
    """Capture une fois les octets utilisés pour que preuve et calcul coïncident."""
    scratch.mkdir()
    files = {}
    hashes = {}
    for role in FILES:
        original = getattr(args, role)
        if original is None:
            files[role] = None
            hashes[role] = None
            continue
        path = scratch / (role + original.suffix.lower())
        if role == "historique" and any(Path(str(original) + tail).exists() for tail in ("-wal", "-journal")):
            raise InputError("instantane_historique_non_ferme")
        if original.is_file():
            blob = file_bytes(original)
            hashes[role] = {"sha256": digest(blob), "format": path.suffix}
            path.write_bytes(blob)
        elif role == "historique":
            raise InputError("instantane_historique_absent")
        else:
            hashes[role] = None
        files[role] = path
    inputs = {path.resolve() for path in (args.ticket, *(getattr(args, role) for role in FILES)) if path is not None}
    if args.sortie.resolve() in inputs:
        raise InputError("conflit_sortie_et_entree")
    cfg = configuration(files["configuration"])
    if cfg["mode"] != "fictif":
        raise InputError("circuit_local_limite_aux_donnees_fictives")
    if cfg["source"] != spec["source"] or sorted(cfg["centres"]) != sorted(spec["centres"]):
        raise InputError("configuration_hors_perimetre_ticket")
    code = {path.name: digest(path.read_bytes()) for path in sorted(Path(__file__).parent.glob("*.py"))}
    proof = {"entrees": hashes, "ticket_sha256": fingerprint(spec), "version_script": VERSION,
             "code_sha256": fingerprint(code), "version_bareme": spec["version_bareme"],
             "bareme_sha256": fingerprint(cfg.get("commissions"))}
    return proof, files


def destination(code):
    if code == "historique_local_indisponible":
        return "ticket technique"
    if code in MISSING_RULES or code in CONTRADICTIONS:
        return "Jeremy"
    return "Back Office"


def report(spec, data):
    audit = data["journal.json"]
    recap = data["recap-centres.json"]["perimetres"]
    money = data["commissions.json"]["perimetres"]
    issues = data["ecarts.json"]["ecarts"]
    expected = {(spec["source"], spec["periode"], centre) for centre in spec["centres"]}
    observed = {(row["source"], row["periode_facturee"], row["centre"]) for row in recap}
    financial_scopes = {(row["source"], row["periode_facturee"], row["centre"]) for row in money}
    missing = audit["etapes"]["rapprochement"] == "bloque"
    scope_error = bool((observed | financial_scopes) - expected) or (not missing and bool(expected - observed))
    stage_blocks = []
    if missing:
        stage_blocks.append("source ou export CRM indisponible")
    if scope_error:
        stage_blocks.append("couverture des centres ou de la période incohérente")
    if any(item["statut"] == "non_calculable" for row in money for item in row.values() if isinstance(item, dict)):
        stage_blocks.append("au moins un chiffre demandé manque de preuve ou de règle")
    details = [{**item, "aiguillage": destination(item["code"])} for item in issues]
    open_delta = any(row["ecart_non_explique"]["statut"] == "a_verifier" for row in money)
    if any(row["commission_calculee"]["statut"] in {"simulation", "provisoire"} for row in money):
        next_action = {"responsable": "Jeremy", "action": "Valider le barème applicable avant usage réel"}
    else:
        next_action = {"responsable": LEAD, "action": "Soumettre les résultats contrôlés au Reviewer"}
    if open_delta:
        next_action = {"responsable": "Jeremy", "action": "Arbitrer l’écart financier inexpliqué"}
    if details:
        first = details[0]
        next_action = {"responsable": first["aiguillage"], "action": "Traiter le contrôle " + first["code"]}
    if scope_error:
        next_action = {"responsable": "Jeremy", "action": "Confirmer le périmètre et fournir un export correspondant"}
    for row in recap:
        row["statut_chiffres"] = "validé" if row["statut"] == "controle" else "provisoire"
    for row in money:
        for value in (value for value in row.values() if isinstance(value, dict)):
            value["statut_chiffre"] = {
                "non_calculable": "non calculable", "confirme": "validé", "calcule": "validé", "solde": "validé",
            }.get(value["statut"], "provisoire")
    return {"mode": "EXEMPLE FICTIF", "ticket": spec, "unites": {"volumes": "EAN uniques",
            "lignes": "lignes source", "finance": "EUR"},
            "definitions": "Contexte MEGA v1, statuts exclusifs et écart = AAF net − encaissement confirmé",
            "compteurs": audit["compteurs"], "nombre_exceptions": len(details), "exceptions": details,
            "statut_rapprochement": "non calculable" if missing else "validé",
            "etapes": audit["etapes"],
            "recap": recap, "finance": money, "blocages": stage_blocks, "prochaine_action": next_action}


def calculate(args, spec, scratch):
    proof, files = context(args, spec, scratch)
    local_state = files["historique"] if files["historique"] is not None else scratch / "nouveau.sqlite"
    raw = scratch / "calcul"
    run(SimpleNamespace(**{role: files[role] for role in FILES if role != "historique"},
                        etat=local_state, sortie=raw, date_observation=spec["date_observation"],
                        livraison=spec["livraison"]))
    data = {name: load_json(raw / name) for name in OUTPUTS[:-1]}
    # L'horodatage d'exécution n'est pas une donnée métier et varie au recalcul.
    data["journal.json"].pop("date_execution_utc")
    data["rapport.json"] = report(spec, json.loads(canonical(data)))
    return proof, data


def model_decision(data, *, flash=None, pro=None, contradiction=False, method=False,
                   complex_adjustment=False, threshold_exceeded=False):
    codes = {item["code"] for item in data["ecarts.json"]["ecarts"]}
    if data["journal.json"]["etapes"]["rapprochement"] == "bloque" or codes & MISSING_RULES:
        return {"parcours": "preuve_manquante", "modele_a_selectionner": None,
                "raison": "une entrée essentielle ou une règle manque"}
    strengthened = (bool(codes & CONTRADICTIONS) or contradiction or method
                    or complex_adjustment or threshold_exceeded)
    if strengthened:
        return {"parcours": "renforce" if pro else "escalade_jeremy", "modele_a_selectionner": pro,
                "raison": "contradiction, méthode, reprise complexe ou seuil déjà validé"}
    return {"parcours": "standard", "modele_a_selectionner": flash,
            "raison": "revue standard après recalcul indépendant"}


def hashes(directory):
    return {name: digest(file_bytes(directory / name)) for name in OUTPUTS}


def handoff(spec, proof, revision, owner, verdict, action):
    return {"ticket": spec["ticket"], "source": spec["source"], "periode": spec["periode"],
            "centres": spec["centres"], "revision": revision, "proprietaire_actif": owner,
            "verdict": verdict, "preuve": proof, "action_attendue": action}


def log(role, reason, verdict, started):
    return {"role": role, "modele_reel": None, "raison": reason, "verdict": verdict,
            "duree_ms": round((time.monotonic() - started) * 1000), "cout": None}


def produce(args, spec, scratch):
    started = time.monotonic()
    proof, data = calculate(args, spec, scratch)
    args.sortie.mkdir(mode=0o700)
    for name in OUTPUTS:
        write_json(args.sortie, name, data[name])
    proof["rapport_sha256"] = fingerprint(hashes(args.sortie))
    result = handoff(spec, proof, args.revision, REVIEWER, "soumis", "Recalculer et comparer la soumission")
    result["journal_decision"] = log(ANALYST, "calcul Python local", "soumis", started)
    write_json(args.sortie, "soumission.json", result)
    return result


def anomaly(check, finding, impact, expected):
    return {"controle": check, "constat": finding, "impact": impact, "attendu": expected}


def review(args, spec, scratch):
    started = time.monotonic()
    proof, data = calculate(args, spec, scratch)
    submitted = load_json(args.soumission / "soumission.json")
    actual = hashes(args.soumission)
    binding = {**proof, "rapport_sha256": fingerprint(actual)}
    differences = []
    if submitted["preuve"] != binding or submitted["ticket"] != spec["ticket"] or submitted["revision"] != args.revision:
        differences.append(anomaly("empreintes", "soumission différente du manifeste ou du ticket",
                                   "verdict non transférable", "nouvelle soumission liée aux bonnes preuves"))
    for name, expected in data.items():
        if fingerprint(load_json(args.soumission / name)) != fingerprint(expected):
            differences.append(anomaly(name, "contenu différent du recalcul indépendant",
                                       "chiffres, états ou exceptions non reproductibles",
                                       "soumettre la sortie recalculée sans modification"))
    route = model_decision(data, contradiction=args.contradiction, method=args.changement_methode,
                           complex_adjustment=args.reprise_complexe, threshold_exceeded=args.seuil_valide_depasse)
    blocks = data["rapport.json"]["blocages"]
    if differences:
        verdict, owner, action = REWORK, ANALYST, "Corriger puis soumettre une nouvelle révision"
    elif blocks or route["parcours"] in {"preuve_manquante", "escalade_jeremy"}:
        verdict, owner, action = BLOCKED, LEAD, data["rapport.json"]["prochaine_action"]["action"]
        if route["parcours"] == "escalade_jeremy":
            action = "Remettre la contradiction ou l’arbitrage documenté à Jeremy"
    else:
        verdict, owner, action = VALID, LEAD, "Vérifier la liaison du verdict avant remise"
    for block in blocks:
        differences.append(anomaly("preuve", block, "rapport final suspendu", action))
    if route["parcours"] == "escalade_jeremy":
        differences.append(anomaly("revue renforcée", route["raison"], "rapport final suspendu",
                                   "arbitrage Jeremy ou revue Pro déjà autorisée"))
    result = handoff(spec, binding, args.revision, owner, verdict, action)
    result.update(anomalies=differences, chemin_modele=route, chiffres_verifiables=data["rapport.json"],
                  journal_decision=log(REVIEWER, route["raison"] + " ; recalcul Python", verdict, started))
    args.sortie.mkdir(mode=0o700)
    write_json(args.sortie, "verdict.json", result)
    return result


def close(args, spec, scratch):
    started = time.monotonic()
    proof, _ = context(args, spec, scratch)
    submitted = load_json(args.soumission / "soumission.json")
    reviewed = load_json(args.verdict)
    binding = {**proof, "rapport_sha256": fingerprint(hashes(args.soumission))}
    same = all(item["preuve"] == binding and item["ticket"] == spec["ticket"]
               and item["revision"] == args.revision for item in (submitted, reviewed))
    accepted = same and reviewed["verdict"] == VALID and not reviewed["anomalies"]
    accepted = accepted and reviewed["journal_decision"]["role"] == REVIEWER
    if accepted:
        result = handoff(spec, binding, args.revision, LEAD, "remis à Jeremy", "Consulter le rapport revu")
        result["rapport"] = load_json(args.soumission / "rapport.json")
    else:
        result = handoff(spec, binding, args.revision, LEAD, BLOCKED,
                         "Obtenir une revue valide de cette révision et de ces preuves")
        if same:
            result["chiffres_verifiables"] = reviewed["chiffres_verifiables"]
    result["journal_decision"] = log(LEAD, "vérification de la liaison et des contrôles bloquants",
                                     result["verdict"], started)
    args.sortie.mkdir(mode=0o700)
    write_json(args.sortie, "remise.json", result)
    return result


def main(argv=None):
    parser = argparse.ArgumentParser(description="Circuit local fictif Lead → Analyst → Reviewer → Lead")
    parser.add_argument("etape", choices=("produire", "revoir", "remettre"))
    for name in ("ticket", "sortie", "configuration", "fournisseur", "crm"):
        parser.add_argument("--" + name, required=True, type=Path)
    for name in ("aaf", "encaissements", "historique", "soumission", "verdict"):
        parser.add_argument("--" + name, type=Path)
    parser.add_argument("--revision", required=True, type=int)
    for name in ("contradiction", "changement_methode", "reprise_complexe", "seuil_valide_depasse"):
        parser.add_argument("--" + name.replace("_", "-"), action="store_true")
    args = parser.parse_args(argv)
    if args.revision < 1 or (args.etape != "produire" and args.soumission is None):
        parser.error("révision et soumission requises pour la revue et la remise")
    if args.etape == "remettre" and args.verdict is None:
        parser.error("verdict requis pour la remise")
    try:
        spec = ticket(args.ticket)
        action = {"produire": produce, "revoir": review, "remettre": close}[args.etape]
        with TemporaryDirectory(dir=os.environ.get("PILOTAGE_TMP")) as temp:
            result = action(args, spec, Path(temp) / "entrees")
    except InputError as exc:
        print(json.dumps({"verdict": BLOCKED, "cause": str(exc)}))
        return 2
    except (OSError, KeyError, TypeError, ValueError):
        print(json.dumps({"verdict": BLOCKED, "cause": "entrée, preuve ou dossier de sortie invalide"}))
        return 2
    print(json.dumps({"verdict": result["verdict"], "proprietaire_actif": result["proprietaire_actif"]}))
    return 0 if result["verdict"] in {"soumis", VALID, "remis à Jeremy"} else 2


if __name__ == "__main__":
    sys.exit(main())
