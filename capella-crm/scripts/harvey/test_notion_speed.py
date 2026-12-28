# Run in the staging copy of the Harvey profile, with no external service.
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import continuous_relay as relay
import study
import harvey_notion as harvey
import notion_speed as speed

pages=[["Puissance",["La puissance est exprimée en kVA. Les kWh indiquent la quantité consommée."]]]
row=list(study.rows(pages))[0]
book={"stamp":study.digest(pages),"pages":pages,"tags":{row[0]:["kva","kwh","puissance"]}}
study.load=lambda:book
packet={"v":2,"tours":3,"passages":[],"catalogue":[[1,"Puissance",1]],"stamp":book["stamp"],"question":"C’est quoi des kVA ?"}
picked=study.choose(packet)
assert harvey.definition(picked)
assert not study.choose(dict(packet,stamp="0"*64))
assert not study.choose(dict(packet,catalogue=[[1,"Remplacée",1]]))
specific="Comment expliquer les kVA à un client inquiet ?"
context=study.choose(dict(packet,question=specific))
assert context["question"]==specific and not harvey.definition(context)
for q in ["C'est quoi une taxe ?","Quelle est la différence entre les kVA et les kWh sur ma facture ?",
          "Calcule la puissance pour mon contrat", "Brouillon de mail", "C’est quoi des euros ?", "Quelle puissance choisir ?"]:
    assert not harvey.definition(dict(picked,question=q))
for q in ["Cest uqoi des kva","Peux-tu m’expliquer la différence entre kVA et kWh ?", "kVA ?"]:
    assert harvey.definition(dict(picked,question=q))
parts=speed.numbered(picked)
assert len(parts)==2
for ids in [[],[0],[1,1],[3],[False],["1"],[2,1]]:
    assert not speed.explain({"appuis":ids,"texte":"Test"},parts)
answer=speed.explain({"appuis":[1],"texte":"Explication"},parts)
assert answer["citations"]==[{"id":1,"citation":parts[0][1]}]
assert not speed.explain({"appuis":[1],"texte":"OK","trop":True},parts)
assert not speed.explain({"appuis":[1],"texte":"OK"},[(1,"x"*191)])

def child(code):
    return subprocess.Popen([sys.executable,"-I","-c","import sys,time;sys.stdin.read();"+code],
                            stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
p=child("print('{\"absent\":true}',flush=True);time.sleep(1)")
assert json.loads(relay.receive(p,"{}"))=={"absent":True}
assert p.poll() is None
p.wait(4)
for code in ["print('broken')","time.sleep(2)","print('x'*8000)","sys.stdout.write('{\"absent\":true}')"]:
    p=child(code)
    try:
        relay.receive(p,"{}",0.45)
        raise AssertionError("invalid output accepted")
    except (ValueError,TimeoutError):
        assert p.poll() is not None
print("PASS Notion · same edition, proof binding, full effort on complex questions, process cleanup and fail-closed output")
