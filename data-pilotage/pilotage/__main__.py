"""Commande sans réseau ni écriture vers les fichiers d'entrée."""

import argparse
import json
import re
import sqlite3
import sys
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

from . import VERSION
from .history import canonical, register
from .ingest import ENERGIES, STATES, InputError, digest, file_bytes, iso_day, issue, observations, period, read_table
from .reporting import DATA, COMPTA, amount, finance, ledger, recap, reconcile

SAFE_NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,79}")


def require(condition):
    if not condition:
        raise InputError("configuration_invalide")


def configuration(path):
    try:
        cfg = json.loads(file_bytes(path))
        require(isinstance(cfg,dict))
        require(isinstance(cfg.get("source"),str) and SAFE_NAME.fullmatch(cfg["source"]))
        centers = cfg["centres"]
        require(isinstance(centers,list) and centers and len(set(centers)) == len(centers))
        require(all(isinstance(s,str) and SAFE_NAME.fullmatch(s) for s in centers))
        for layer in ("fournisseur","crm"):
            aliases = cfg["statuts"][layer]
            require(isinstance(aliases,dict) and set(aliases.values()) <= set(STATES))
            require(all(key == key.strip().casefold() for key in aliases))
        require(cfg.get("separateur_csv",",") in (",",";","\t"))
        require(cfg.get("onglet_fournisseur") is None or isinstance(cfg["onglet_fournisseur"],str))
        require(cfg.get("mode") in ("fictif","controle"))
        rules = cfg.get("commissions")
        if rules is not None:
            require(isinstance(rules,dict) and rules.get("validation") in ("simulation","valide"))
            require(cfg["mode"] != "fictif" or rules["validation"] == "simulation")
            require(isinstance(rules["statuts_eligibles"],list)
                    and set(rules["statuts_eligibles"]) <= (set(STATES)-{"unknown"}))
            require(isinstance(rules["baremes"],list))
            seen = set()
            for entry in rules["baremes"]:
                key = (entry["periode"], entry["centre"], entry["produit"])
                require(period(key[0]) and key[1] in centers and key[2] in ENERGIES and key not in seen)
                amount(entry["montant_eur"])
                seen.add(key)
        return cfg
    except (KeyError, TypeError, ValueError, InputError) as exc:
        raise InputError("configuration_invalide") from exc


def path_check(args):
    inputs = {path.resolve() for path in (args.fournisseur,args.crm,args.configuration,args.aaf,args.encaissements) if path}
    out = args.sortie.resolve()
    state = args.etat.resolve()
    if out in inputs or state in inputs or out == state or out in state.parents:
        raise InputError("chemins_sortie_et_entrees_en_conflit")
    if out.exists():
        raise InputError("dossier_de_sortie_deja_existant")


def table(path, cfg, blob=None, sheet=None):
    return read_table(file_bytes(path) if blob is None else blob, path.suffix.lower(),
                      sheet=sheet,delimiter=cfg.get("separateur_csv",","))


def optional_ledger(path, cfg, label, issues):
    if path is None:
        issues.append(issue(label+"_non_fourni",label,COMPTA))
        return {}, "non_fourni"
    try:
        if path.suffix.lower() != ".csv":
            raise InputError("format_financier_csv_requis")
        return ledger(table(path,cfg),cfg,label,issues), "lu"
    except InputError as exc:
        issues.append(issue(str(exc),label,COMPTA))
        return {}, "bloque"


def write_json(directory, name, data):
    path = directory / name
    with path.open("x", encoding="utf-8") as file:
        json.dump(data, file, ensure_ascii=False, indent=2)
        file.write("\n")


def run(args):
    path_check(args)
    if iso_day(args.date_observation) is None or not SAFE_NAME.fullmatch(args.livraison):
        raise InputError("date_observation_ou_identite_de_livraison_invalide")
    cfg = configuration(args.configuration)
    # La création exclusive protège les récapitulatifs et évite deux écritures concurrentes.
    args.sortie.mkdir(mode=0o700,parents=True,exist_ok=False)

    issues = []
    supplier = None
    crm = None
    fingerprint = None
    history = None
    counters = {}
    steps = dict(octets_fournisseur="non_execute",ouverture_fournisseur="non_execute",
                 identifiants_fournisseur="non_execute",historisation="non_execute")
    try:
        blob = file_bytes(args.fournisseur)
        fingerprint = digest(blob)
        steps["octets_fournisseur"] = "lus"
        supplied = table(args.fournisseur,cfg,blob=blob,sheet=cfg.get("onglet_fournisseur"))
        steps["ouverture_fournisseur"] = "ouverte"
        candidate, warnings, outside = observations(supplied,cfg,supplier=True)
        steps["identifiants_fournisseur"] = "controles"
        issues.extend(warnings)
        counters.update(lignes_fournisseur=len(supplied.rows), observations_fournisseur=len(candidate),
                        lignes_fournisseur_hors_perimetre=outside)
        mapping = digest(canonical({"schema":1,"suffixe":args.fournisseur.suffix.lower(),
            "onglet":cfg.get("onglet_fournisseur"),"separateur":cfg.get("separateur_csv",","),
            "centres":sorted(cfg["centres"]),"statuts":cfg["statuts"]["fournisseur"]}).encode())
        args.etat.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        supplier,history=register(args.etat,cfg["source"],args.livraison,fingerprint,args.date_observation,candidate,mapping)
        steps["historisation"] = history["classification"]
        if history["date_declaree_differe"]:
            issues.append(issue("date_declaree_differe_du_rejeu","fournisseur",DATA))
    except (InputError, OSError, sqlite3.Error) as exc:
        code = str(exc) if isinstance(exc,InputError) else "historique_local_indisponible"
        issues.append(issue(code,"fournisseur","Back Office Belgique" if isinstance(exc,InputError) else DATA))
        steps["fournisseur"] = "bloque"
        stage = next((name for name,state in steps.items() if state == "non_execute"),None)
        if stage:
            steps[stage] = "bloque"

    try:
        crm_table = table(args.crm,cfg)
        crm,warnings,outside = observations(crm_table,cfg,supplier=False)
        issues.extend(warnings)
        counters.update(lignes_crm=len(crm_table.rows), observations_crm=len(crm), lignes_crm_hors_perimetre=outside)
        steps["crm"] = "lu"
    except InputError as exc:
        issues.append(issue(str(exc),"crm","Référent CRM Belgique"))
        steps["crm"] = "bloque"
    aaf,steps["aaf"] = optional_ledger(args.aaf,cfg,"aaf",issues)
    cash,steps["encaissement"] = optional_ledger(args.encaissements,cfg,"encaissement",issues)
    business_date = history["date_observation"] if history else args.date_observation
    first = history.pop("premieres_observations") if history else {}
    counts,invalid,affected = reconcile(supplier or [],crm,issues)
    steps["rapprochement"] = "execute" if supplier is not None and crm is not None else "bloque"
    rows,scopes = recap(supplier or [],cfg["source"],business_date,first,issues)
    commissions = finance(scopes,aaf,cash,cfg,affected,invalid,issues)
    if supplier is not None and not cfg.get("commissions"):
        issues.append(issue("regle_commission_absente","règles de commissions",DATA))
    if supplier is not None and (not supplier or any(item["code"].startswith("ean_") for item in issues if item["source"]=="fournisseur")):
        steps["identifiants_fournisseur"] = "controles_avec_exceptions"
        for row in rows:
            row["statut"] = "provisoire"
    mode = "EXEMPLE FICTIF" if cfg["mode"] == "fictif" else "TRAITEMENT LOCAL À CONTRÔLER"
    verdict = "partiel" if supplier is None or crm is None or issues else "traite"
    summary = {"mode":mode,"source":cfg["source"],"date_observation":business_date,
               "perimetres":rows,"historique":history}
    errors = {"mode":mode,"rapprochement":dict(sorted(counts.items())),"ecarts":issues}
    audit = {"mode":mode,"source":cfg["source"],"version_script":VERSION,"date_rapport":args.date_observation,
             "date_observation_retenue":business_date,"date_execution_utc":datetime.now(timezone.utc).isoformat(),
             "empreinte_fournisseur_sha256":fingerprint,"etapes":steps,"compteurs":counters,
             "exceptions":dict(sorted(Counter(item["code"] for item in issues).items())),"verdict":verdict}
    write_json(args.sortie,"recap-centres.json",summary)
    write_json(args.sortie,"ecarts.json",errors)
    write_json(args.sortie,"commissions.json",{"mode":mode,"devise":"EUR","perimetres":commissions})
    write_json(args.sortie,"journal.json",audit)
    return audit, 2 if supplier is None else 0


def main(argv=None):
    parser = argparse.ArgumentParser(description="Reporting MEGA local — aucune connexion aux sources.")
    for field in ("fournisseur","crm","configuration","etat","sortie"):
        parser.add_argument("--"+field,type=Path,required=True)
    parser.add_argument("--date-observation",required=True)
    parser.add_argument("--livraison",required=True)
    parser.add_argument("--aaf",type=Path)
    parser.add_argument("--encaissements",type=Path)
    args = parser.parse_args(argv)
    try:
        audit,exit_code = run(args)
    except InputError as exc:
        print(json.dumps({"verdict":"bloque","cause":str(exc)}))
        return 2
    except OSError:
        print(json.dumps({"verdict":"bloque","cause":"sortie_locale_indisponible"}))
        return 2
    print(json.dumps({"verdict":audit["verdict"],"exceptions":audit["exceptions"]},ensure_ascii=True))
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
