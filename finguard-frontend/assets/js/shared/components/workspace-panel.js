/** Full-width workspace view; keeps parent list mounted, restores focus/scroll on return. */
export function mountWorkspace(panel, {triggerEl=document.activeElement, dirty=()=>false}={}) {
  const main=document.getElementById('main-content');
  if (!main) throw new Error('Workspace is not ready.');
  const previous=Array.from(main.children).map(node=>({node,hidden:node.hidden,inert:node.inert}));
  const previousScroll=main.scrollTop;
  previous.forEach(({node})=>{node.hidden=true;node.inert=true;});
  panel.classList.add('workspace-panel');
  panel.tabIndex=-1;
  main.append(panel);main.scrollTop=0;panel.focus({preventScroll:true});
  const beforeUnload=e=>{if(dirty()){e.preventDefault();e.returnValue='';}};
  window.addEventListener('beforeunload',beforeUnload);
  let closed=false;
  return ()=>{
    if(closed)return;closed=true;
    window.removeEventListener('beforeunload',beforeUnload);
    panel.remove();
    previous.forEach(({node,hidden,inert})=>{node.hidden=hidden;node.inert=inert;});
    main.scrollTop=previousScroll;
    if(triggerEl?.isConnected)triggerEl.focus({preventScroll:true});
    else main.focus({preventScroll:true});
  };
}
