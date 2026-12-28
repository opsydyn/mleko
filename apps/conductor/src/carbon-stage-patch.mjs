// An editor boundary between the hardware and the checked draft. All writes
// go back through Blood, sharing the editor's undo, audition and save paths.
export function installStagePatch({core,dialog,read,commit,focus}){
  const tab=document.createElement('button');
  tab.dataset.view='stage';
  tab.type='button';
  tab.setAttribute('aria-pressed','false');
  tab.textContent='Stage';
  dialog.querySelector('[data-view=patch]').after(tab);
  const panel=document.createElement('fieldset');
  panel.id='ce-stage';
  panel.hidden=true;
  panel.setAttribute('aria-label','Visual patch');
  dialog.querySelector('#ce-patch').after(panel);
  const notify=()=>dialog.dispatchEvent(new Event('mleko:projection'));
  const selected=()=>read().syntax?.projections.find(p=>p.target===panel.dataset.target);
  panel.stage={
    targets:core.projectionTargets,
    draft(){
      const {draft}=read();
      if(!dialog.open||panel.hidden||!draft?.ok)return;
      return {plan:draft,sources:core.projectionSources(draft)};
    },
    select(target){
      panel.dataset.target=target;
      focus(selected());
    },
    edit(target,patch){
      if(!this.draft())return;
      panel.dataset.target=target;
      const {syntax}=read();
      if(commit(syntax.setProjection(target,patch)))focus(selected());
    }
  };
  function refresh(){
    if(panel.hidden)return;
    panel.disabled=!read().draft?.ok;
    panel.dispatchEvent(new Event('mleko:stage-patch'));
    notify();
  }
  return {
    selected,refresh,
    show(view){
      if(view==='stage'){
        panel.hidden=false;
        refresh();
      }else if(!panel.hidden){
        panel.hidden=true;
        panel.dispatchEvent(new Event("mleko:stage-patch"));
        notify();
      }
    }
  };
}
