#!/bin/sh
# Recette fictive, depuis data-pilotage. Cette commande nécessite root dans le bac POSIX.
# Usage : sh tests/recette-posix.sh [chemin-hermes utilisateur-hermes]
set -eu
project=$(pwd -P)
lab=$(mktemp -d /tmp/capella-data-recette.XXXXXXXX)
trap 'rm -rf -- "$lab"' EXIT
shared=$(getent group nogroup | cut -d: -f3)
test -n "$shared"
chmod 0711 "$lab"

as_role() {
    user=$1
    shift
    uid=$(id -u "$user")
    setpriv --reuid="$uid" --regid="$shared" --clear-groups \
        env -i PATH=/usr/bin:/bin HOME="$lab" LANG=C.UTF-8 PYTHONDONTWRITEBYTECODE=1 "$@"
}

setup_role() {
    install -d -m 0700 -o "$1" "$lab/$2"
}

install -d -m 0755 "$lab/app"
cp -r "$project/pilotage" "$lab/app/"
chmod -R a+rX,go-w "$lab/app"
install -d -m 0550 -g nogroup "$lab/entrees" "$lab/scelle"
for file in "$project"/exemples/*.csv "$project"/exemples/*.json; do
    install -m 0440 -g nogroup "$file" "$lab/entrees/"
done
for ledger in aaf encaissements; do chmod 0640 "$lab/entrees/$ledger-novembre-fictif.csv"; done
printf '%s\n' 'MEGA,CENTRE-DEMO-SUD,2026-11,AAF-CIRCUIT-SUD,0.00,confirme,net_ajustements_inclus' \
    >> "$lab/entrees/aaf-novembre-fictif.csv"
printf '%s\n' 'MEGA,CENTRE-DEMO-SUD,2026-11,BANQUE-CIRCUIT-SUD,0.00,confirme,encaissement' \
    >> "$lab/entrees/encaissements-novembre-fictif.csv"
chmod 0440 "$lab/entrees/"*
setup_role nobody analyst
setup_role daemon reviewer
setup_role www-data lead
cd "$lab/app"

circuit() {
    role=$1
    shift
    as_role "$role" python3 -B -m pilotage.circuit "$@" --ticket "$lab/entrees/ticket-fictif.json" \
        --configuration "$lab/entrees/regles-fictives.json" --fournisseur "$lab/entrees/mega-novembre-fictif.csv" \
        --crm "$lab/entrees/crm-novembre-fictif.csv" --aaf "$lab/entrees/aaf-novembre-fictif.csv" \
        --encaissements "$lab/entrees/encaissements-novembre-fictif.csv"
}

seal() {
    install -d -m 0550 -g nogroup "$2"
    for file in "$1"/*.json; do install -m 0440 -g nogroup "$file" "$2/"; done
}

denied() {
    if as_role "$1" sh -c 'printf interdit >> "$1"' check "$2" 2>/dev/null; then
        printf 'Échec ACL : écriture accordée à %s\n' "$1" >&2
        exit 1
    fi
}

status_two() {
    rc=0
    "$@" || rc=$?
    test "$rc" -eq 2
}

circuit nobody produire --revision 1 --sortie "$lab/analyst/v1"
as_role nobody python3 - "$lab/analyst/v1" <<'PY'
import json, sys
from pathlib import Path
from pilotage.circuit import fingerprint, hashes
folder = Path(sys.argv[1])
report = folder / "rapport.json"
data = json.loads(report.read_bytes())
data["finance"][0]["commission_calculee"]["montant_eur"] = "999.00"
report.write_text(json.dumps(data))
manifest = folder / "soumission.json"
data = json.loads(manifest.read_bytes())
data["preuve"]["rapport_sha256"] = fingerprint(hashes(folder))
manifest.write_text(json.dumps(data))
PY
seal "$lab/analyst/v1" "$lab/scelle/v1"
if ! as_role daemon cat "$lab/scelle/v1/rapport.json" >/dev/null; then
    namei -l "$lab/scelle/v1/rapport.json" >&2
    exit 1
fi
denied nobody "$lab/entrees/mega-novembre-fictif.csv"
denied daemon "$lab/scelle/v1/rapport.json"
denied daemon "$lab/scelle/v1/nouveau.txt"
denied nobody "$lab/reviewer/verdict.json"
printf 'ACL POSIX : Analyst écrit sa sortie et ne modifie pas les sources. Reviewer lit la soumission et ne peut ni écraser ni ajouter dans ce dossier.\n'
status_two circuit daemon revoir --revision 1 --soumission "$lab/scelle/v1" --sortie "$lab/reviewer/v1"
circuit nobody produire --revision 2 --sortie "$lab/analyst/v2"
seal "$lab/analyst/v2" "$lab/scelle/v2"
circuit daemon revoir --revision 2 --soumission "$lab/scelle/v2" --sortie "$lab/reviewer/v2"
seal "$lab/reviewer/v1" "$lab/scelle/verdict-v1"
seal "$lab/reviewer/v2" "$lab/scelle/verdict-v2"
denied nobody "$lab/scelle/verdict-v2/verdict.json"
status_two circuit www-data remettre --revision 2 --soumission "$lab/scelle/v2" \
    --verdict "$lab/scelle/verdict-v1/verdict.json" --sortie "$lab/lead/perime"
circuit www-data remettre --revision 2 --soumission "$lab/scelle/v2" \
    --verdict "$lab/scelle/verdict-v2/verdict.json" --sortie "$lab/lead/final"
for file in "$lab/reviewer/v1/verdict.json" "$lab/reviewer/v2/verdict.json" \
            "$lab/lead/perime/remise.json" "$lab/lead/final/remise.json"; do
    python3 - "$file" <<'PY'
import json, sys
from pathlib import Path
data=json.loads(Path(sys.argv[1]).read_bytes())
print(json.dumps({key:data[key] for key in ("ticket","revision","verdict","preuve","journal_decision","anomalies") if key in data},ensure_ascii=False))
PY
done

if [ "$#" -eq 2 ]; then
    bin=$1
    role=$2
    setup_role "$role" hermes-test
    home="$lab/hermes-test"
    hermes_test() {
        runuser -u "$role" -- env -i PATH=/usr/bin:/bin HOME="$home" HERMES_HOME="$home/.hermes" \
            PYTHONDONTWRITEBYTECODE=1 LANG=C.UTF-8 "$bin" "$@"
    }
    for profile in capella-lead-data capella-data-analyst-be capella-data-reviewer; do
        hermes_test profile create "$profile" --no-credentials --no-skills
        target="$home/.hermes/profiles/$profile"
        test -d "$target"
        cp -R "$project/hermes/$profile/." "$target/"
        install -D -m 0640 "$project/hermes/contexte/MEGA-v1.md" "$target/references/MEGA.md"
        chown -R "$role:$(id -gn "$role")" "$target"
        test ! -f "$target/auth.json"
        hermes_test -p "$profile" skills list --source local
    done
fi
