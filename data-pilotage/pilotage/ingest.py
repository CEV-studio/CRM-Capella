"""Lecture locale des tables de test et normalisation traçable."""

import csv
import hashlib
import io
import re
import zipfile
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

STATES = ("signed", "active", "canceled", "terminated", "pending", "unknown")
ENERGIES = {"electricite", "gaz"}
MONTH = re.compile(r"[0-9]{4}-(0[1-9]|1[0-2])")
EXACT_EAN = re.compile(r"[0-9]{18}")
LIMIT_BYTES = 30_000_000
LIMIT_EXPANDED = 120_000_000
LIMIT_ROWS = 100_000


class InputError(Exception):
    """Un code publiable dans le journal, sans contenu de fichier."""


@dataclass(frozen=True)
class Table:
    headers: tuple
    rows: list


def issue(code, source, owner, row=None, field=None):
    return {"code": code, "source": source, "destinataire": owner, "ligne": row, "champ": field}


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def file_bytes(path):
    try:
        with path.open("rb") as stream:
            data = stream.read(LIMIT_BYTES + 1)
    except OSError as exc:
        raise InputError("fichier_inaccessible") from exc
    if len(data) > LIMIT_BYTES:
        raise InputError("fichier_trop_volumineux")
    return data


def xlsx_rows(blob, sheet_name):
    if blob.startswith(bytes.fromhex("d0cf11e0a1b11ae1")):
        raise InputError("classeur_chiffre_ou_format_xls_non_pris_en_charge")
    try:
        from openpyxl import load_workbook
    except ImportError as exc:
        raise InputError("lecteur_xlsx_non_installe") from exc

    try:
        with zipfile.ZipFile(io.BytesIO(blob)) as archive:
            if sum(item.file_size for item in archive.infolist()) > LIMIT_EXPANDED:
                raise InputError("classeur_trop_volumineux")
        workbook = load_workbook(io.BytesIO(blob), read_only=True, data_only=False, keep_links=False)
        try:
            if sheet_name and sheet_name not in workbook.sheetnames:
                raise InputError("onglet_introuvable")
            sheet = workbook[sheet_name] if sheet_name else workbook.active
            yield from sheet.iter_rows(values_only=True)
        finally:
            workbook.close()
    except InputError:
        raise
    except Exception as exc:
        raise InputError("classeur_illisible") from exc


def read_table(blob, extension, *, sheet=None, delimiter=","):
    try:
        if extension == ".csv":
            rows = iter(csv.reader(io.StringIO(blob.decode("utf-8-sig"), newline=""), delimiter=delimiter, strict=True))
        elif extension == ".xlsx":
            rows = iter(xlsx_rows(blob, sheet))
        else:
            raise InputError("format_non_pris_en_charge")
        first = next(rows, ())
        if len(first) > 160:
            raise InputError("colonnes_trop_nombreuses")
        headers = tuple(str(value or "").strip().lower() for value in first)
        filled = [header for header in headers if header]
        if not filled or len(filled) != len(set(filled)):
            raise InputError("entetes_manquantes_ou_dupliquees")
        body = []
        for line, values in enumerate(rows, 2):
            if line > LIMIT_ROWS + 1:
                raise InputError("nombre_de_lignes_depasse")
            if any(value is not None and value != "" for value in values[len(headers):]):
                raise InputError("ligne_plus_large_que_les_entetes")
            if any(value is not None and value != "" for value in values):
                body.append((line, dict(zip(headers, values))))
        return Table(headers, body)
    except (csv.Error, UnicodeError) as exc:
        raise InputError("csv_illisible") from exc


def text(value):
    return value.strip() if isinstance(value, str) else ""


def iso_day(value):
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if isinstance(value, str):
        try:
            if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
                return date.fromisoformat(value).isoformat()
        except ValueError:
            pass
    return None


def period(value):
    if isinstance(value, date) and value.day == 1:
        return value.strftime("%Y-%m")
    return value if isinstance(value, str) and MONTH.fullmatch(value) and value[:4] != "0000" else None


def require_headers(table, required):
    if not required.issubset(table.headers):
        raise InputError("colonnes_requises_manquantes")


def observations(table, config, *, supplier):
    required = {"centre", "statut", "periode_facturee"}
    if not supplier:
        required.add("source")
    require_headers(table, required)
    if not {"ean", "ean_electricite", "ean_gaz"}.intersection(table.headers):
        raise InputError("colonnes_ean_manquantes")
    if "ean" in table.headers and not {"ean_electricite", "ean_gaz"}.intersection(table.headers) and "produit" not in table.headers:
        raise InputError("colonne_produit_manquante")
    layer = "fournisseur" if supplier else "crm"
    owner = "Back Office Belgique" if supplier else "Référent CRM Belgique"
    data = []
    issues = []
    outside = 0
    aliases = config["statuts"][layer]
    allowed_centers = set(config["centres"])

    for line, row in table.rows:
        if not supplier and not text(row.get("source")):
            issues.append(issue("source_absente",layer,owner,line,"source"))
            continue
        if text(row.get("source")) and text(row["source"]).casefold() != config["source"].casefold():
            outside += 1
            continue
        product = text(row.get("produit")).casefold()
        # Un code produit explicite hors énergie ne rejoint aucun total énergie.
        if product and product not in ENERGIES and product not in {"mixte", "dual"}:
            outside += 1
            issues.append(issue("hors_perimetre",layer,owner,line,"produit"))
            continue
        raw_status = text(row.get("statut")).casefold()
        state = aliases.get(raw_status, "unknown")
        if state == "unknown":
            issues.append(issue("statut_inconnu",layer,owner,line,"statut"))
        raw_center = text(row.get("centre"))
        center = raw_center if raw_center in allowed_centers else None
        if center is None:
            issues.append(issue("centre_non_reconnu",layer,owner,line,"centre"))
        billed = period(row.get("periode_facturee"))
        if billed is None:
            issues.append(issue("periode_facturee_non_validee",layer,owner,line,"periode_facturee"))
        effect = iso_day(row.get("date_effet")) if supplier else None
        if supplier and row.get("date_effet") not in (None, "") and effect is None:
            issues.append(issue("date_effet_invalide",layer,owner,line,"date_effet"))
        fields = [("ean_electricite","electricite"), ("ean_gaz","gaz"), ("ean",product)]
        found = False
        line_seen = set()
        for field, energy in fields:
            value = row.get(field)
            if value is None or value == "":
                continue
            found = True
            # Une cellule numérique Excel peut avoir perdu les derniers chiffres.
            if isinstance(value,(int,float,Decimal)) and not isinstance(value,bool):
                issues.append(issue("ean_excel_numerique_non_verifiable",layer,owner,line,field))
                continue
            if not isinstance(value,str) or not EXACT_EAN.fullmatch(value):
                code = "ean_texte_scientifique_non_verifiable" if isinstance(value,str) and re.fullmatch(r"[0-9.,]+[eE][+-]?[0-9]+",value) else "ean_invalide"
                issues.append(issue(code,layer,owner,line,field))
                continue
            if energy not in ENERGIES:
                issues.append(issue("produit_ean_absent_ou_ambigu",layer,owner,line,field))
                continue
            key = (value,energy)
            if key in line_seen:
                continue
            line_seen.add(key)
            data.append({"ean":digest(value.encode("ascii")),"produit":energy,"centre":center,
                         "periode":billed,"statut":state,"effet":effect,"ligne":line})
        if not found:
            issues.append(issue("ean_absent",layer,owner,line,"ean"))
    return data, issues, outside
