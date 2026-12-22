/** Keyboard-accessible page finder; contains only the signed-in role's links. */
import {el,clearNode} from '../utils/dom.js';

export function filterNavigation(items,search=''){
  const words=String(search).trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(item=>words.every(word=>item.label.toLowerCase().includes(word)));
}

export function installQuickNavigation(trigger,items){
  const search=el('input',{className:'form-input',attrs:{type:'search',placeholder:'Find a page…','aria-label':'Find a banking page',autocomplete:'off'}});
  const results=el('div',{className:'page-finder-results',attrs:{'aria-live':'polite'}});
  const close=el('button',{className:'btn btn-secondary btn-sm',text:'Close',attrs:{type:'button'},on:{click:()=>dialog.close()}});
  const dialog=el('dialog',{className:'page-finder',attrs:{'aria-labelledby':'page-finder-heading'},children:[
    el('div',{className:'page-finder-header',children:[el('h2',{text:'Find a page',attrs:{id:'page-finder-heading'}}),close]}),
    search,results,el('p',{className:'page-finder-hint',text:'Use ↑ ↓ to navigate, Enter to open, Esc to close.'})
  ]});
  let previous=null;
  function render(){
    clearNode(results);
    const matches=filterNavigation(items,search.value);
    if(!matches.length){results.append(el('p',{className:'page-finder-empty',text:'No matching pages.'}));return;}
    matches.forEach(item=>results.append(el('a',{className:'page-finder-link',attrs:{href:item.path},children:[el('span',{text:item.label}),el('span',{text:'›',attrs:{'aria-hidden':'true'}})]})));
  }
  function open(){
    if(dialog.open||document.querySelector('dialog[open]')) return;
    previous=document.activeElement;search.value='';render();dialog.showModal();search.focus();
  }
  search.addEventListener('input',render);
  dialog.addEventListener('keydown',e=>{
    const links=[...results.querySelectorAll('a')]; if(!links.length)return;
    const i=links.indexOf(document.activeElement);
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();links[(i<0?(e.key==='ArrowDown'?0:links.length-1):(i+(e.key==='ArrowDown'?1:-1)+links.length)%links.length)].focus();}
    if(e.key==='Enter'&&document.activeElement===search){e.preventDefault();links[0].click();}
  });
  dialog.addEventListener('close',()=>{if(previous?.isConnected)previous.focus();});
  trigger.addEventListener('click',open);
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){e.preventDefault();open();}});
  document.body.append(dialog);
}
