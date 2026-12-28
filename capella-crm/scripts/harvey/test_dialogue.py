"""Offline regression tests, no CRM account or connection needed."""
import json
import tempfile
import threading
from pathlib import Path
from unittest.mock import patch

import continuous_relay as relay
import notion_coach as coach
import study

sentence="La puissance s'exprime en kVA, la quantité consommée en kWh."
pages=[["Énergie",[sentence]]]
book={"pages":pages,"stamp":study.digest(pages)}
packet={"v":2,"catalogue":[[1,"Énergie",1]],"passages":[],"tours":3,"question":"C’est quoi des kVA ?","stamp":book["stamp"]}
batch=[(sentence,[1,1])]
lesson=[1,"kVA","Le kVA indique une puissance électrique.","Le kVA exprime une puissance."]
for bad in [[False,*lesson[1:]],[2,*lesson[1:]],[1,"USD",*lesson[2:]],[1,"kVA","kVA et puissance 123","kVA, puissance garantie"]]:
    assert not coach.clean(bad,batch)
term,entry=coach.clean(lesson,batch)
assert term=="kva" and len(entry[2])==2
assert coach.subjects("Quelle est la différence entre les kWh et les kVA ?")==("kva","kwh")
with tempfile.TemporaryDirectory() as temp,patch.object(coach,"FILE",Path(temp)/"dict"),patch.object(study,"load",return_value=book):
    coach.write({"stamp":book["stamp"],"items":{term:entry},"cursor":1})
    assert packet["question"] not in coach.FILE.read_text()
    for q in ["C'est quoi des kVA ?", "Cest quoi des kVA", "kVA ?", "Explique-moi les kVA simplement", "Peux-tu m’expliquer les kVA ?"]:
        response=json.loads(relay.quick_answer(study.compact(dict(packet,question=q))))
        assert response["instant"] and response["citations"]==[{"id":1,"citation":sentence}]
    for q in ["Brouillon de mail pour le kVA","Quel prix pour 9 kVA ?","C'est quoi des kVA sur ma facture ?",
              "Mes kVA (Contexte des questions précédentes — kVA)","Quel contrat choisir ?","Explique le kVA à un client", "kWh ?"]:
        assert not relay.quick_answer(study.compact(dict(packet,question=q)))
    for change in [{"tours":2},{"stamp":"0"*64},{"catalogue":[[1,"Autre",1]]},{"suite":1},{"v":1}]:
        assert not coach.quick(dict(packet,**change))
    result=[]
    with patch.object(relay,"call_model",side_effect=AssertionError):
        relay.serve(study.compact(packet),None,result.append)
    assert json.loads(result[0])["instant"]
    entry[1]="Citation étrangère au document."
    coach.write({"stamp":book["stamp"],"items":{term:entry}})
    assert not coach.quick(packet)
    coach.FILE.write_text("{")
    assert not relay.quick_answer(study.compact(packet))

# A long call must not hold back the other user's question.
class Done(Exception):pass
class Wake:
    def idle(self,delay):pass
event=threading.Event()
order=[]
jobs=iter([{"mode":"continuous","id":i} for i in [1,2]])
def get():
    j=next(jobs,None)
    if j:return j
    raise Done
def run(job):
    if job["id"]==1:
        assert event.wait(3)
    order.append(job["id"])
    if job["id"]==2:event.set()
try:
    relay.run_queue(get,run,Wake())
except Done:
    pass
assert order==[2,1]
print("PASS Harvey · proof, edition, neutral requests, failure handling and two simultaneous users")
