import contextlib
import io
import json
import os
import shutil
import tempfile
import unittest
from pathlib import Path

from pilotage.circuit import BLOCKED, REWORK, VALID, fingerprint, hashes, main, model_decision

EXAMPLES = Path(__file__).resolve().parents[1] / "exemples"


class CircuitTest(unittest.TestCase):
    def setUp(self):
        work = tempfile.TemporaryDirectory(dir=os.environ.get("PILOTAGE_TMP"))
        self.addCleanup(work.cleanup)
        self.root = Path(work.name)
        for name in ("mega", "crm", "aaf", "encaissements"):
            shutil.copyfile(EXAMPLES / f"{name}-novembre-fictif.csv", self.root / f"{name}.csv")
        # Complète les pièces du Sud sur cette copie pour isoler la preuve du refus logique.
        with (self.root / "aaf.csv").open("a", encoding="utf-8") as file:
            file.write("MEGA,CENTRE-DEMO-SUD,2026-11,AAF-CIRCUIT-SUD,0.00,confirme,net_ajustements_inclus\n")
        with (self.root / "encaissements.csv").open("a", encoding="utf-8") as file:
            file.write("MEGA,CENTRE-DEMO-SUD,2026-11,BANQUE-CIRCUIT-SUD,0.00,confirme,encaissement\n")
        self.cfg = self.root / "regles.json"
        shutil.copyfile(EXAMPLES / "regles-fictives.json", self.cfg)

    def invoke(self, step, revision, output, *extra, code=0):
        arguments = [step, "--ticket", str(EXAMPLES / "ticket-fictif.json"), "--revision", str(revision),
                     "--sortie", str(self.root / output), "--configuration", str(self.cfg)]
        for flag, name in (("fournisseur", "mega"), ("crm", "crm"), ("aaf", "aaf"),
                           ("encaissements", "encaissements")):
            arguments.extend(("--" + flag, str(self.root / (name + ".csv"))))
        with contextlib.redirect_stdout(io.StringIO()) as stdout:
            self.assertEqual(main([*arguments, *extra]), code, stdout.getvalue)
        filename = {"produire": "soumission.json", "revoir": "verdict.json", "remettre": "remise.json"}[step]
        return self.read(output, filename)

    def read(self, directory, name):
        return json.loads((self.root / directory / name).read_bytes())

    def write(self, directory, name, value):
        (self.root / directory / name).write_text(json.dumps(value), encoding="utf-8")

    def test_refus_total_faux_puis_validation_nouvelle_revision(self):
        self.invoke("produire", 1, "v1")
        wrong = self.read("v1", "rapport.json")
        wrong["finance"][0]["commission_calculee"]["montant_eur"] = "999.00"
        self.write("v1", "rapport.json", wrong)
        # Une empreinte cohérente ne suffit pas. Le total est recalculé avec des entrées identiques.
        manifest = self.read("v1", "soumission.json")
        manifest["preuve"]["rapport_sha256"] = fingerprint(hashes(self.root / "v1"))
        self.write("v1", "soumission.json", manifest)
        first = self.invoke("revoir", 1, "review1", "--soumission", str(self.root / "v1"), code=2)
        self.assertEqual(first["verdict"], REWORK)
        self.assertEqual([a["controle"] for a in first["anomalies"]], ["rapport.json"])
        self.assertEqual(first["chiffres_verifiables"]["finance"][0]["commission_calculee"]["montant_eur"], "60.00")
        self.invoke("produire", 2, "v2")
        old = self.invoke("remettre", 2, "old", "--soumission", str(self.root / "v2"),
                          "--verdict", str(self.root / "review1" / "verdict.json"), code=2)
        self.assertEqual(old["verdict"], BLOCKED)
        reviewed = self.invoke("revoir", 2, "review2", "--soumission", str(self.root / "v2"))
        self.assertEqual(reviewed["verdict"], VALID)
        self.assertEqual(reviewed["chemin_modele"]["parcours"], "standard")
        final = self.invoke("remettre", 2, "final", "--soumission", str(self.root / "v2"),
                            "--verdict", str(self.root / "review2" / "verdict.json"))
        self.assertEqual(final["verdict"], "remis à Jeremy")
        # Même un ancien verdict valide cesse de couvrir de nouveaux octets d'entrée.
        with (self.root / "crm.csv").open("ab") as file:
            file.write(b"\n")
        changed = self.invoke("remettre", 2, "changed", "--soumission", str(self.root / "v2"),
                              "--verdict", str(self.root / "review2" / "verdict.json"), code=2)
        self.assertEqual(changed["verdict"], BLOCKED)

    def test_lot_mixte_anomalies_distinctes(self):
        path = self.root / "mega.csv"
        with path.open("a", encoding="utf-8") as file:
            file.write("CENTRE-DEMO-NORD,en attente,2026-11,gaz,1.23E+17,,,\n")
            file.write("CENTRE-DEMO-NORD,en attente,2026-11,gaz,000000000000001099,,,\n")
        self.invoke("produire", 1, "lot")
        result = self.invoke("revoir", 1, "review", "--soumission", str(self.root / "lot"))
        report = result["chiffres_verifiables"]
        self.assertEqual(report["compteurs"]["lignes_fournisseur"], 7)
        self.assertEqual(sum(row["ean_uniques"] for row in report["recap"]), 7)
        self.assertEqual(report["recap"][0]["actives"], 2)
        codes = {item["code"]: item["aiguillage"] for item in report["exceptions"]}
        self.assertEqual(codes["absent_crm"], "Back Office")
        self.assertTrue(any(code.startswith("ean_") for code in codes))

    def test_source_absente_ne_declenche_pas_pro(self):
        (self.root / "crm.csv").unlink()
        self.invoke("produire", 1, "lot")
        result = self.invoke("revoir", 1, "review", "--soumission", str(self.root / "lot"), code=2)
        self.assertEqual(result["verdict"], BLOCKED)
        self.assertEqual(result["chemin_modele"]["parcours"], "preuve_manquante")
        value = result["chiffres_verifiables"]
        self.assertEqual(value["statut_rapprochement"], "non calculable")
        self.assertEqual(value["recap"][0]["ean_uniques"], 3)
        self.assertIsNone(result["journal_decision"]["modele_reel"])

    def test_contradiction_achemine_vers_jeremy_sans_pro_autorise(self):
        crm = self.root / "crm.csv"
        crm.write_text(crm.read_text(encoding="utf-8").replace("activé", "signé", 1), encoding="utf-8")
        self.invoke("produire", 1, "lot")
        result = self.invoke("revoir", 1, "review", "--soumission", str(self.root / "lot"), code=2)
        self.assertEqual(result["chemin_modele"]["parcours"], "escalade_jeremy")
        self.assertEqual(result["verdict"], BLOCKED)
        data = {name: self.read("lot", name) for name in ("journal.json", "ecarts.json")}
        self.assertEqual(model_decision(data, flash="Flash-démo", pro="Pro-démo")["parcours"], "renforce")


if __name__ == "__main__":
    unittest.main()
