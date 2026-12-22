/** Existing drawer API, now presented as a full-page workspace for records and forms. */
import {el} from '../utils/dom.js';
import {confirmDialog} from './dialog.js';
import {mountWorkspace} from './workspace-panel.js';

export function createDrawer({title,subtitle='',content,actions=[],onClose=null,confirmClose=null,triggerEl=null,canClose=null}){
  const uid='workspace-'+Date.now()+'-'+Math.random().toString(36).slice(2);
  const panel=el('section',{className:'record-workspace',attrs:{'aria-labelledby':uid}});
  const back=el('button',{className:'btn btn-secondary',text:'‹ Back to list',attrs:{type:'button'},on:{click:()=>close()}});
  const header=el('header',{className:'workspace-header',children:[back,el('div',{children:[
    el('h1',{text:title,attrs:{id:uid}}),subtitle?el('p',{text:subtitle}):null
  ].filter(Boolean)})]});
  const body=el('div',{className:'workspace-body',children:[content]});
  panel.append(header,body);
  if(actions.length)panel.append(el('footer',{className:'workspace-footer',children:actions.filter(Boolean)}));
  const restore=mountWorkspace(panel,{triggerEl:triggerEl||document.activeElement,dirty:()=>!!confirmClose?.()});
  let closed=false,waiting=false;
  function forceClose(){if(closed)return;closed=true;restore();onClose?.();}
  async function close(){
    if(closed||waiting||canClose?.()===false)return;
    if(confirmClose?.()){
      waiting=true;
      const discard=await confirmDialog({title:'Discard unsaved changes?',content:'Your changes will be lost.',confirmText:'Discard',cancelText:'Keep editing',isDanger:true});
      waiting=false;if(!discard)return;
    }
    forceClose();
  }
  return {close,forceClose,el:panel,bodyEl:body};
}
