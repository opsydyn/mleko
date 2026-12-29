"""Start a separate editable song from a pending candidate, retaining its immutable parent history."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess


def fork(pal, folder, bundle, proposal):
    folder.mkdir(mode=0o700)
    parent = folder/'parent'
    def run(project,*args):
        return subprocess.check_output([pal,'history',project,*args])
    snapshot = folder/'Parent.history.json'
    shutil.copyfile(bundle,snapshot)
    status = json.loads(run(parent,'import',snapshot))
    plan = next((p for p in status['proposals'] if p['proposal']==proposal and p['state']=='pending'),None)
    if not plan:
        raise ValueError('Choose a pending proposal on the current song')
    score = folder/'Origin.json'
    run(parent,'export',score,'--candidate',proposal)
    project = folder/'song'
    new = json.loads(run(project,'init',score))
    run(project,'checkpoint','Origin','--actor','operator','--id','origin','--expect',new['head'])
    run(project,'export',folder/'Branch.history.json','--bundle')
    lineage = dict(parent=status['project'], head=status['head'], tip=status['last_record'],
                   proposal=proposal, name=plan['recipe']['operation_id'], branch=new['project'],
                   origin=new['head'], candidate=plan['candidate'])
    (folder/'Lineage.json').write_text(json.dumps(lineage,indent=2))
    return lineage


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder',type=Path)
    parser.add_argument('history',type=Path)
    parser.add_argument('proposal')
    parser.add_argument('--pal',type=Path,default=Path(__file__).resolve().parents[1]/'target/release/acid-pal')
    args=parser.parse_args()
    print(fork(args.pal,args.folder,args.history,args.proposal))
