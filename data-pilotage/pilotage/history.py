"""Livraisons, octets et versions métier dans un journal transactionnel local."""

import json
import sqlite3
from collections import Counter, defaultdict
from contextlib import closing

from .ingest import InputError, digest

APPLICATION_ID = 0x43445031
SCHEMA = (
    """CREATE TABLE snapshots (
        id INTEGER PRIMARY KEY,
        source TEXT NOT NULL, observed TEXT NOT NULL,
        revision INTEGER NOT NULL, comparable TEXT NOT NULL,
        records TEXT NOT NULL,
        UNIQUE(source,observed,revision)
    )""",
    """CREATE TABLE payloads (
        source TEXT NOT NULL, fingerprint TEXT NOT NULL, snapshot_id INTEGER NOT NULL,
        mapping TEXT NOT NULL, PRIMARY KEY(source,fingerprint),
        FOREIGN KEY(snapshot_id) REFERENCES snapshots(id)
    )""",
    """CREATE TABLE deliveries (
        source TEXT NOT NULL, delivery TEXT NOT NULL, fingerprint TEXT NOT NULL, declared TEXT NOT NULL,
        PRIMARY KEY(source,delivery),
        FOREIGN KEY(source,fingerprint) REFERENCES payloads(source,fingerprint)
    )""",
)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",",":"))


def business_row(row):
    return {key:value for key,value in row.items() if key != "ligne"}


def compare(before, after):
    previous = Counter(canonical(business_row(record)) for record in before)
    current = Counter(canonical(business_row(record)) for record in after)
    return {
        "observations_ajoutees":sum((current-previous).values()),
        "observations_retires":sum((previous-current).values()),
    }


def register(db_path, source, delivery, fingerprint, report_date, records, mapping):
    """Un rejeu conserve sa date d'observation d'origine et n'ajoute pas d'observation."""
    with closing(sqlite3.connect(db_path, timeout=15)) as conn:
        conn.execute("PRAGMA foreign_keys=ON")
        with conn:
            conn.execute("BEGIN IMMEDIATE")
            application_id = conn.execute("PRAGMA application_id").fetchone()[0]
            schema_version = conn.execute("PRAGMA user_version").fetchone()[0]
            if application_id == 0 and schema_version == 0:
                exists = conn.execute("SELECT 1 FROM sqlite_schema LIMIT 1").fetchone()
                if exists:
                    raise InputError("fichier_etat_etranger")
                for statement in SCHEMA:
                    conn.execute(statement)
                conn.execute(f"PRAGMA application_id={APPLICATION_ID}")
                conn.execute("PRAGMA user_version=1")
            elif (application_id,schema_version) != (APPLICATION_ID,1):
                raise InputError("fichier_etat_etranger")
            delivered = conn.execute("SELECT fingerprint,declared FROM deliveries WHERE source=? AND delivery=?",
                                     (source,delivery)).fetchone()
            if delivered is not None and delivered != (fingerprint,report_date):
                raise InputError("identite_livraison_conflit")
            payload = conn.execute("""SELECT p.snapshot_id,s.observed,s.revision,p.mapping
                FROM payloads p JOIN snapshots s ON s.id=p.snapshot_id
                WHERE p.source=? AND p.fingerprint=?""",(source,fingerprint)).fetchone()
            change = None
            if payload:
                snapshot, observed, revision, saved_mapping = payload
                if saved_mapping != mapping:
                    raise InputError("configuration_de_lecture_modifiee_pour_ces_octets")
                classification = "rejeu_octets_identiques"
            else:
                comparable = digest(canonical(sorted(canonical(business_row(row)) for row in records)).encode())
                last = conn.execute("""SELECT id,revision,comparable,records FROM snapshots
                     WHERE source=? AND observed=? ORDER BY revision DESC LIMIT 1""",(source,report_date)).fetchone()
                observed = report_date
                if last and last[2] == comparable:
                    snapshot, revision = last[:2]
                    classification = "nouvel_emballage_observations_identiques"
                else:
                    revision = last[1]+1 if last else 1
                    if last:
                        change = compare(json.loads(last[3]),records)
                    classification = "revision_meme_date" if last else "nouvelle_observation"
                    snapshot = conn.execute("""INSERT INTO snapshots(source,observed,revision,comparable,records)
                        VALUES (?,?,?,?,?)""",(source,observed,revision,comparable,canonical(records))).lastrowid
                conn.execute("INSERT INTO payloads VALUES (?,?,?,?)",(source,fingerprint,snapshot,mapping))
            if delivered is None:
                conn.execute("INSERT INTO deliveries VALUES (?,?,?,?)",(source,delivery,fingerprint,report_date))
            versions = conn.execute("""SELECT s.observed,s.records FROM snapshots s
                WHERE s.source=? AND s.revision=(SELECT MAX(t.revision) FROM snapshots t
                    WHERE t.source=s.source AND t.observed=s.observed)
                ORDER BY s.observed""",(source,)).fetchall()
    first, transitions = timeline(versions)
    return records, {
        "classification":classification,"date_observation":observed,"revision":revision,
        "date_declaree_differe":observed != report_date,"comparaison_revision":change,
        "premieres_observations":first,"transitions":transitions,"dates_observees":len(versions),
    }


def timeline(snapshots):
    first = {}
    previous = {}
    transitions = []
    for day, content in snapshots:
        by_ean = defaultdict(list)
        for item in json.loads(content):
            by_ean[(item["ean"],item["produit"])].append(item)
        for key, items in by_ean.items():
            first.setdefault(key,day)
            if len(items) != 1 or items[0]["statut"] == "unknown":
                previous.pop(key,None)
                continue
            new = items[0]
            old = previous.get(key)
            if old and old != new["statut"]:
                transitions.append({
                    "reference_ean":key[0],"produit":key[1],"de":old,"vers":new["statut"],
                    "premiere_observation":first[key],"date_constat":day,
                    "date_effet_fournisseur":new["effet"],"periode_facturee":new["periode"],
                })
            previous[key] = new["statut"]
    return first, transitions
