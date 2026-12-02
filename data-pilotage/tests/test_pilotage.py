import json
import os
import sqlite3
import tempfile
import unittest
from argparse import Namespace
from contextlib import closing
from pathlib import Path

from pilotage.__main__ import run
from pilotage.ingest import digest

BASE = Path(__file__).resolve().parents[1] / "exemples"
PROVIDER = BASE / "mega-novembre-fictif.csv"
ID_A = "000000000000001011"
ID_B = "000000000000001012"
ID_C = "000000000000001013"


class PilotTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(dir=os.environ.get("PILOTAGE_TMP"))
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.db = self.root / "state.sqlite"
        self.count = 0

    def path(self, name, content):
        path = self.root / name
        path.write_text(content,encoding="utf-8")
        return path

    def launch(self, supplier=PROVIDER, date="2026-11-20", **overrides):
        self.count += 1
        output = self.root / f"sortie-{self.count}"
        options = dict(fournisseur=supplier,crm=BASE/"crm-novembre-fictif.csv",configuration=BASE/"regles-fictives.json",
                       etat=self.db,sortie=output,date_observation=date,livraison=f"L-{self.count}",
                       aaf=BASE/"aaf-novembre-fictif.csv",encaissements=BASE/"encaissements-novembre-fictif.csv")
        options.update(overrides)
        audit,code = run(Namespace(**options))
        get = lambda name: json.loads((output / name).read_text(encoding="utf-8"))
        return code,audit,get("recap-centres.json"),get("ecarts.json"),get("commissions.json")

    def totals(self):
        with closing(sqlite3.connect(self.db)) as con:
            return tuple(con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
                         for table in ("deliveries","payloads","snapshots"))

    def test_mixte_deux_ean_et_sommes_independantes(self):
        before = PROVIDER.read_bytes()
        code,audit,recap,issues,money = self.launch()
        self.assertEqual(code,0)
        self.assertEqual(audit["compteurs"]["lignes_fournisseur"],5)
        self.assertEqual(audit["compteurs"]["observations_fournisseur"],6)
        self.assertEqual(sum(r["ean_uniques"] for r in recap["perimetres"]),6)
        self.assertEqual(recap["perimetres"][0]["actives"],2)
        self.assertEqual(issues["rapprochement"]["rapproches"],6)
        north = money["perimetres"][0]
        self.assertEqual(north["commission_calculee"]["montant_eur"],"60.00")
        self.assertEqual(north["commission_calculee"]["statut"],"simulation")
        self.assertEqual(north["facturable_aaf"]["montant_eur"],"57.00")
        self.assertEqual(north["encaissement"]["montant_eur"],"50.00")
        self.assertEqual(north["ecart_non_explique"]["montant_eur"],"7.00")
        self.assertEqual(PROVIDER.read_bytes(),before)
        self.assertNotIn(ID_A,json.dumps(audit))

    def test_xlsx_arrondi_et_absent_crm_sont_distincts(self):
        try:
            from openpyxl import Workbook
        except ImportError:
            self.skipTest("openpyxl optionnel")
        file = self.root / "fictif.xlsx"
        workbook = Workbook()
        sheet = workbook.active
        sheet.append(["centre","statut","periode_facturee","produit","ean"])
        sheet.append(["CENTRE-DEMO-NORD","effectif","2026-11","electricite",541000000000000000])
        sheet.append(["CENTRE-DEMO-NORD","effectif","2026-11","electricite","000000000000001099"])
        sheet.append(["CENTRE-DEMO-NORD","effectif","2026-11","gaz",ID_B])
        workbook.save(file)
        _,audit,recap,errors,_ = self.launch(file)
        self.assertEqual(audit["etapes"]["identifiants_fournisseur"],"controles_avec_exceptions")
        found = {row["code"]:row for row in errors["ecarts"]}
        self.assertEqual(found["ean_excel_numerique_non_verifiable"]["ligne"],2)
        self.assertEqual(found["absent_crm"]["ligne"],3)
        self.assertEqual(recap["perimetres"][0]["ean_uniques"],2)

    def test_rejeu_autre_livraison_et_autre_date_sans_doublon(self):
        self.launch()
        self.launch(livraison="L-1")
        _,_,recap,_,_ = self.launch(date="2026-11-21")
        self.assertEqual(self.totals(),(2,1,1))
        self.assertEqual(recap["historique"]["classification"],"rejeu_octets_identiques")
        self.assertEqual(recap["date_observation"],"2026-11-20")
        self.assertTrue(recap["historique"]["date_declaree_differe"])
        self.assertEqual(recap["historique"]["transitions"],[])

    def test_emballage_et_revision_meme_date(self):
        self.launch()
        content = PROVIDER.read_text(encoding="utf-8")
        lines = content.splitlines()
        repack = self.path("repack.csv","\n".join([lines[0],*reversed(lines[1:])])+"\n")
        _,_,identical,_,_=self.launch(repack)
        self.assertEqual(identical["historique"]["classification"],"nouvel_emballage_observations_identiques")
        revised = self.path("revised.csv",content.replace("en attente","effectif"))
        _,_,recap,_,_=self.launch(revised)
        self.assertEqual(self.totals(),(3,3,2))
        self.assertEqual(recap["historique"]["revision"],2)
        self.assertEqual(recap["historique"]["comparaison_revision"],
                         {"observations_ajoutees":1,"observations_retires":1})
        self.assertEqual(recap["historique"]["transitions"],[])

    def test_transition_datee_sans_nouvel_ean(self):
        self.launch()
        later = self.path("later.csv",PROVIDER.read_text(encoding="utf-8").replace(
            f"en attente,2026-11,electricite,{ID_C},,,",f"effectif,2026-11,electricite,{ID_C},,,2026-11-24"))
        _,_,recap,_,_=self.launch(later,date="2026-11-25")
        self.assertEqual(sum(r["ean_uniques"] for r in recap["perimetres"]),6)
        self.assertEqual(sum(r["premieres_observations"] for r in recap["perimetres"]),0)
        change, = recap["historique"]["transitions"]
        self.assertEqual(change["reference_ean"],digest(ID_C.encode()))
        self.assertEqual((change["de"],change["vers"]),("pending","active"))
        self.assertEqual((change["premiere_observation"],change["date_effet_fournisseur"],change["date_constat"],change["periode_facturee"]),
                         ("2026-11-20","2026-11-24","2026-11-25","2026-11"))
        self.launch(later,date="2026-11-25")
        self.assertEqual(self.totals(),(3,2,2))

    def test_fichier_illisible_et_preuves_financieres_disponibles(self):
        file = self.root / "peu-lisible.xlsx"
        file.write_bytes(b"not an Excel file")
        code,audit,recap,issues,money = self.launch(file)
        self.assertEqual(code,2)
        self.assertEqual(audit["etapes"]["rapprochement"],"bloque")
        self.assertEqual(audit["etapes"]["crm"],"lu")
        self.assertEqual(audit["empreinte_fournisseur_sha256"],digest(file.read_bytes()))
        self.assertEqual(recap["perimetres"],[])
        self.assertEqual(issues["ecarts"][0]["code"],"classeur_illisible")
        self.assertEqual(money["perimetres"][0]["facturable_aaf"]["montant_eur"],"57.00")
        self.assertIsNone(money["perimetres"][0]["commission_calculee"]["montant_eur"])

    def test_regle_absente_ne_bloque_ni_comptage_ni_aaf(self):
        config = json.loads((BASE/"regles-fictives.json").read_text(encoding="utf-8"))
        config.pop("commissions")
        _,audit,recap,_,money = self.launch(configuration=self.path("rules.json",json.dumps(config)))
        self.assertEqual(audit["exceptions"]["regle_commission_absente"],1)
        self.assertEqual(sum(x["ean_uniques"] for x in recap["perimetres"]),6)
        self.assertIsNone(money["perimetres"][0]["commission_calculee"]["montant_eur"])
        self.assertEqual(money["perimetres"][0]["facturable_aaf"]["montant_eur"],"57.00")

    def test_ambiguite_exclut_commission_et_perimetres_distincts(self):
        crm = (BASE/"crm-novembre-fictif.csv").read_text(encoding="utf-8")
        dupe = self.path("crm.csv",crm + f"MEGA,CENTRE-DEMO-NORD,activé,2026-11,gaz,{ID_B}\n"
                                      f"AUTRE,CENTRE-DEMO-NORD,activé,2026-11,electricite,{ID_A}\n")
        _,audit,recap,issues,money = self.launch(crm=dupe)
        self.assertEqual(audit["compteurs"]["lignes_crm_hors_perimetre"],1)
        self.assertEqual(issues["rapprochement"]["ambigu"],1)
        self.assertEqual(recap["perimetres"][0]["ean_uniques"],3)
        self.assertEqual(money["perimetres"][0]["commission_calculee"]["montant_eur"],"42.00")
        self.assertEqual(money["perimetres"][0]["commission_calculee"]["statut"],"provisoire")

    def test_aaf_duplique_ne_compte_qu_une_fois(self):
        first = (BASE/"aaf-novembre-fictif.csv").read_text(encoding="utf-8")
        doubled = self.path("duplicate-aaf.csv",first+first.splitlines()[1]+"\n")
        _,_,_,_,money=self.launch(aaf=doubled)
        self.assertEqual(money["perimetres"][0]["facturable_aaf"]["montant_eur"],"57.00")
        self.assertEqual(money["perimetres"][0]["ecart_non_explique"]["montant_eur"],"7.00")

    def test_source_et_telecom_hors_du_comptage(self):
        content = PROVIDER.read_text(encoding="utf-8")
        file = self.path("sources.csv",content + "CENTRE-DEMO-NORD,effectif,2026-11,telecom,000000000000000777,,,\n")
        _,audit,recap,_,_ = self.launch(file)
        self.assertEqual(audit["compteurs"]["lignes_fournisseur_hors_perimetre"],1)
        self.assertEqual(sum(row["ean_uniques"] for row in recap["perimetres"]),6)

    def test_identite_de_livraison_ne_change_pas_d_octets(self):
        self.launch()
        file = self.path("conflict.csv",PROVIDER.read_text(encoding="utf-8").replace("en attente","effectif"))
        code,audit,_,_,_=self.launch(file,livraison="L-1")
        self.assertEqual(code,2)
        self.assertEqual(audit["exceptions"]["identite_livraison_conflit"],1)
        self.assertEqual(self.totals(),(1,1,1))

    def test_base_etrangere_reste_intacte(self):
        with closing(sqlite3.connect(self.db)) as con:
            con.execute("CREATE TABLE unrelated (n INTEGER)")
        before = self.db.read_bytes()
        code,audit,_,_,_=self.launch()
        self.assertEqual(code,2)
        self.assertEqual(audit["exceptions"]["fichier_etat_etranger"],1)
        self.assertEqual(self.db.read_bytes(),before)


if __name__ == "__main__":
    unittest.main()
