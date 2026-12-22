import {el,clearNode} from '../../shared/utils/dom.js';
import {formatDate} from '../../shared/utils/formatters.js';
import {bankingService} from '../../services/banking.js';
import {pageHeader,errorState} from '../../shared/components/index.js';
import {field,input,btn,sectionTitle,blank,simpleTable,pager,downloadCsv,errorBox} from '../../shared/components/bank-ui.js';

export async function mount(container){
  const action=input('search',{placeholder:'e.g. ACCOUNT_TRANSFER',maxlength:100}),start=input('date'),end=input('date'),error=errorBox(),result=el('section',{className:'card bank-panel'});
  let filters={},seq=0;
  const apply=btn('Apply filters',()=>{
    if(start.value&&end.value&&start.value>end.value){error.textContent='From date must be before or equal to To date.';return;}
    error.textContent='';filters={action:action.value.trim(),start:start.value,end:end.value};load();
  },true);
  container.append(pageHeader({title:'Audit activity',description:'Review recorded system events and operational actions.'}),
    el('section',{className:'card bank-panel',children:[el('div',{className:'bank-filter-grid',children:[field('Event name',action),field('From date',start),field('To date',end)]}),error,el('div',{className:'bank-actions',children:[apply,btn('Clear',()=>{action.value=start.value=end.value='';filters={};error.textContent='';load()})]})]}),result);
  async function load(offset=0){
    const current=++seq;clearNode(result);result.append(el('p',{text:'Loading audit activity…'}));
    try{
      const data=await bankingService.audit({...filters,limit:25,offset});
      if(current!==seq)return;
      clearNode(result);
      const items=data.items||[],exportBtn=btn('Export displayed CSV',()=>downloadCsv('BankCore_Audit.csv',[['Event ID','Time','Actor','Role','Action','Reference'],...items.map(r=>[r.log_id,r.created_at,r.actor_name,r.actor_role,r.action,r.object_ref])]));
      exportBtn.disabled=!items.length;result.append(sectionTitle('Audit events',exportBtn));
      if(items.length)result.append(simpleTable(['Event ID','Timestamp','Actor / role','Event','Object reference'],items.map(r=>[r.log_id,formatDate(r.created_at),el('div',{children:[el('strong',{text:r.actor_name}),el('small',{className:'bank-subline',text:r.actor_role||'System'})]}),r.action,r.object_ref||'—'])));
      else result.append(blank('No events match','Change the filters to view a wider period.'));
      result.append(pager(offset,items.length,data.has_more,25,load));
    }catch(e){if(current===seq){clearNode(result);result.append(errorState({title:'Could not load audit events',message:e.message,onRetry:()=>load(offset)}));}}
  }
  load();
}
