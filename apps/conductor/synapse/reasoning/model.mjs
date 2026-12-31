export function kinds(policy){
  return ['conclusion',policy.questions&&'question',policy.challenges&&'challenge',
    policy.experiments&&'experiment','support'].filter(Boolean);
}
export function validLink(kind,target,policy){
  return kinds(policy).includes(kind)&&
    (kind==='conclusion'?!target:kind==='support'||kind==='challenge'?!!target:true);
}

// Recompute the history from retained records. A deleted observation leaves no
// score or text behind. Only explicit support and challenge change the balance.
export function history(root,notes,policy){
  let balance=0;
  const points=notes.filter(n=>n.target===root.id).reverse().map(note=>{
    balance+=note.kind==='support'?1:note.kind==='challenge'?-1:0;
    return {note,balance};
  });
  const status=balance<0?'Contested':balance>=policy.evidence?'Supported':'Open';
  return {points,balance,status,held:balance<0&&policy.hold};
}
