"""Comptage, rapprochement et récapitulatif financier par périmètre."""

import re
from collections import Counter, defaultdict
from decimal import Decimal

from .ingest import ENERGIES, STATES, InputError, issue, period, require_headers, text

COLUMNS = dict(signed="signes",active="actives",canceled="annules",terminated="resilies",
               pending="en_attente",unknown="inconnus")
BO = "Back Office Belgique"
CRM = "Référent CRM Belgique"
DATA = "Lead Data & Pilotage"
COMPTA = "Comptabilité Belgique"
MONEY = re.compile(r"-?[0-9]{1,14}(?:[.,][0-9]{1,2})?")


def match_key(row):
    return (row["ean"],row["produit"],row["periode"])


def index(records):
    groups = defaultdict(list)
    for row in records:
        if row["periode"]:
            groups[match_key(row)].append(row)
    return groups


def reconcile(supplier, crm, issues):
    supplier_index = index(supplier)
    crm_index = index(crm or [])
    invalid = set()
    stats = Counter()
    affected = set()
    for key, rows in supplier_index.items():
        if len(rows) != 1:
            for row in rows:
                issues.append(issue("ambigu_fournisseur","fournisseur",BO,row["ligne"],"ean"))
            invalid.add(key)
            stats["ambigu"] += 1
            continue
        row = rows[0]
        if crm is None:
            affected.add(key)
            continue
        candidates = crm_index.get(key, [])
        if not candidates:
            issues.append(issue("absent_crm","fournisseur",CRM,row["ligne"],"ean"))
            affected.add(key)
            stats["absent_crm"] += 1
        elif len(candidates) != 1:
            issues.append(issue("ambigu_crm","crm",CRM,candidates[0]["ligne"],"ean"))
            invalid.add(key)
            stats["ambigu"] += 1
        else:
            candidate = candidates[0]
            if row["statut"] != candidate["statut"] and "unknown" not in (row["statut"],candidate["statut"]):
                issues.append(issue("statut_contradictoire","fournisseur et CRM",DATA,row["ligne"],"statut"))
                affected.add(key)
                stats["statut_contradictoire"] += 1
            elif candidate["statut"] == "unknown":
                affected.add(key)
                stats["statut_crm_non_verifie"] += 1
            else:
                stats["rapproches"] += 1
            if candidate["centre"] and candidate["centre"] != row["centre"]:
                issues.append(issue("centre_contradictoire","fournisseur et CRM",DATA,row["ligne"],"centre"))
                affected.add(key)
    observed_periods = {key[2] for key in supplier_index}
    for key, rows in crm_index.items():
        if key[2] in observed_periods and key not in supplier_index:
            issues.append(issue("absent_fournisseur","crm",BO,rows[0]["ligne"],"ean"))
            stats["absent_fournisseur"] += 1
    return stats, invalid, affected


def recap(supplier, source, report_date, first, issues):
    """Un EAN compte une fois par période, sans être attribué à deux centres."""
    by_ean = defaultdict(list)
    for row in supplier:
        by_ean[(row["periode"],row["ean"])].append(row)
    scopes = defaultdict(list)
    for (billed, _), records in by_ean.items():
        centers = {record["centre"] for record in records}
        products = {record["produit"] for record in records}
        states = {record["statut"] for record in records}
        assigned = records[0]["centre"] if len(centers) == 1 else None
        unambiguous = len(centers) == len(products) == len(states) == 1
        state = records[0]["statut"] if unambiguous else "unknown"
        if not unambiguous:
            issues.append(issue("ean_attribution_ambigue","fournisseur",BO,records[0]["ligne"],"ean"))
        row = {**records[0],"centre":assigned,"statut":state,"fiable":unambiguous and len(records)==1}
        scopes[(billed,assigned)].append(row)
    result = []
    for (billed, center), records in sorted(scopes.items(),key=lambda x:((x[0][0] or ""),(x[0][1] or ""))):
        counts = Counter(row["statut"] for row in records)
        first_seen = sum(first.get((row["ean"],row["produit"])) == report_date for row in records)
        result.append({"source":source,"periode_facturee":billed,"centre":center,
                       "date_observation":report_date,"ean_uniques":len(records),
                       "premieres_observations":first_seen, **{name:counts[state] for state,name in COLUMNS.items()},
                       "statut":"controle" if billed and center and not counts["unknown"] else "provisoire"})
    return result, scopes


def amount(value):
    if not isinstance(value,str) or not MONEY.fullmatch(value.strip()):
        raise InputError("montant_invalide")
    return Decimal(value.strip().replace(",","."))


def ledger(table, config, kind, issues):
    require_headers(table,{"source","centre","periode_facturee","reference","montant_eur","confirmation","base"})
    expected_base = "net_ajustements_inclus" if kind == "aaf" else "encaissement"
    records = {}
    scopes = defaultdict(list)
    unavailable = set()
    for line, row in table.rows:
        if text(row.get("source")).casefold() != config["source"].casefold():
            if not text(row.get("source")):
                issues.append(issue("source_absente",kind,COMPTA,line,"source"))
            continue
        center = text(row.get("centre"))
        billed = period(row.get("periode_facturee"))
        reference = text(row.get("reference"))
        if center not in config["centres"] or not billed:
            issues.append(issue("perimetre_financier_invalide",kind,COMPTA,line))
            continue
        scope = (billed,center)
        if not reference or text(row.get("base")).casefold() != expected_base or text(row.get("confirmation")).casefold() != "confirme":
            unavailable.add(scope)
            issues.append(issue("preuve_financiere_non_confirmee",kind,COMPTA,line))
            continue
        try:
            qty = amount(row.get("montant_eur"))
        except InputError:
            unavailable.add(scope)
            issues.append(issue("montant_invalide",kind,COMPTA,line,"montant_eur"))
            continue
        previous = records.get(reference)
        if previous is not None:
            if previous != (scope,qty):
                unavailable.update((scope,previous[0]))
                issues.append(issue("reference_financiere_ambigue",kind,COMPTA,line,"reference"))
            continue
        records[reference] = (scope,qty)
        scopes[scope].append(qty)
    return {key: None if key in unavailable else sum(scopes[key],Decimal(0)) for key in (scopes.keys() | unavailable)}


def money_value(value, state, reason=None):
    return {"montant_eur":str(value.quantize(Decimal("0.01"))) if value is not None else None,
            "statut":state,"cause":reason}


def finance(scopes, aaf, cash, config, affected, invalid, issues):
    rules = config.get("commissions") or {}
    rates = {(entry["periode"],entry["centre"],entry["produit"]):amount(entry["montant_eur"])
             for entry in rules.get("baremes",[])}
    status_filter = set(rules.get("statuts_eligibles",[]))
    result = []
    keys = scopes.keys() | aaf.keys() | cash.keys()
    for billed, center in sorted(keys,key=lambda x:(x[0] or "",x[1] or "")):
        scope = (billed,center)
        records = scopes.get(scope, [])
        total = Decimal(0)
        known = 0
        uncertain = False
        missing_rule = 0
        excluded_ambiguous = 0
        for row in records:
            key = match_key(row)
            if not row["fiable"] or key in invalid or row["statut"] == "unknown":
                excluded_ambiguous += 1
                continue
            if row["statut"] not in status_filter:
                continue
            rate = rates.get((billed,center,row["produit"]))
            if rate is None:
                missing_rule += 1
                issues.append(issue("bareme_manquant","règles de commissions",DATA,row["ligne"],"montant_eur"))
                continue
            total += rate
            known += 1
            uncertain |= key in affected
        if not status_filter or not rules.get("baremes") or not billed or not center or not records:
            calculated = money_value(None,"non_calculable","barème, périmètre ou observations manquants")
        elif missing_rule or excluded_ambiguous:
            calculated = money_value(total if known else None,"provisoire" if known else "non_calculable",
                                     "total partiel : barème absent ou observations ambiguës")
        elif rules.get("validation") != "valide":
            calculated = money_value(total,"simulation","barème de test ou non validé")
        elif uncertain:
            calculated = money_value(total,"provisoire","écarts de rapprochement à contrôler")
        else:
            calculated = money_value(total,"calcule","estimation selon le barème validé")
        invoiced = aaf.get(scope)
        paid = cash.get(scope)
        if billed and center:
            for value, label in ((invoiced,"aaf"),(paid,"encaissement")):
                if value is None:
                    issues.append({**issue("preuve_par_centre_non_disponible",label,COMPTA),
                                   "centre":center,"periode_facturee":billed})
        result.append({"source":config["source"],"periode_facturee":billed,"centre":center,
                       "commission_calculee":calculated,"lignes_commissionnees":known,
                       "facturable_aaf":money_value(invoiced,"confirme" if invoiced is not None else "non_calculable",
                                                   None if invoiced is not None else "AAF net confirmé absent ou ambigu"),
                       "encaissement":money_value(paid,"confirme" if paid is not None else "non_calculable",
                                                 None if paid is not None else "preuve d’encaissement absente ou ambiguë"),
                       "ecart_non_explique":money_value(invoiced-paid,"a_verifier" if invoiced != paid else "solde") if invoiced is not None and paid is not None
                       else money_value(None,"non_calculable","comparaison AAF–encaissement impossible")})
    return result
