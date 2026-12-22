import {el,clearNode} from '../../shared/utils/dom.js';
import {formatDate} from '../../shared/utils/formatters.js';
import {bankingService} from '../../services/banking.js';
import {accountsService} from '../../services/accounts.js';
import {pageHeader,statusChip,showToast,errorState,confirmDialog} from '../../shared/components/index.js';
import {field,select,textarea,btn,link,sectionTitle,blank,simpleTable,pager,accountLabel,detailRows,errorBox} from '../../shared/components/bank-ui.js';

const kinds=[['CHEQUE_BOOK','Cheque book request'],['CONTACT_UPDATE','Contact details update'],['TRANSACTION_QUERY','Transaction enquiry'],['GENERAL_HELP','General assistance']];
const kindName=k=>kinds.find(x=>x[0]===k)?.[1]||k;
export async function mount(container,{user}){
  const customer=user.role==='CUSTOMER',officer=user.role==='BANK_OFFICER';
  const main=el('div'), heading=pageHeader({title:customer?'Service requests':'Customer service queue',description:customer?'Raise a request and track the bank’s response.':officer?'Review incoming requests and record a response.':'Read-only oversight of customer requests.'});
  container.append(heading,main);
  let filter='',seq=0;
  const pendingKey='finguard_request_pending_'+user.user_id;
  function readPending(){try{return JSON.parse(sessionStorage.getItem(pendingKey)||'null')}catch{return null}}
  async function list(offset=0){
    clearNode(main);
    const panel=el('section',{className:'card bank-panel'}),status=select([['','All statuses'],['SUBMITTED','Submitted'],['IN_REVIEW','In review'],['RESOLVED','Resolved'],['REJECTED','Rejected']]);
    status.value=filter;status.addEventListener('change',()=>{filter=status.value;list()});
    panel.append(sectionTitle(customer?'My requests':'Service requests',customer?btn('New request',create,true):null),
      el('div',{className:'bank-filter-grid',children:[field('Status',status),btn('Refresh',()=>list(offset))]}));
    const result=el('div',{attrs:{'aria-live':'polite'},children:[el('p',{text:'Loading requests…'})]});panel.append(result);main.append(panel);
    const current=++seq;
    try{
      const page=await bankingService.requests({status:filter,limit:25,offset});
      if(current!==seq)return;
      clearNode(result);
      const rows=page.items||[];
      if(!rows.length)result.append(blank('No requests found',customer?'Create a request if you need help.':'There are no requests matching the selected status.'));
      else result.append(simpleTable([...(customer?[]:['Customer']),'Reference / date','Request type','Account','Status',''],rows.map(r=>[
        ...(customer?[]:[el('div',{children:[el('strong',{text:r.customer_name}),el('small',{className:'bank-subline',text:r.customer_number})]})]),
        el('div',{children:[el('strong',{text:'SR-'+r.request_id}),el('small',{className:'bank-subline',text:formatDate(r.created_at)})]}),
        kindName(r.kind),r.account_last4?'•••• '+r.account_last4:'—',statusChip(r.status),btn('View',()=>view(r))
      ])));
      result.append(pager(offset,rows.length,page.has_more,25,list));
    }catch(e){if(current===seq){clearNode(result);result.append(errorState({title:'Unable to load requests',message:e.message,onRetry:()=>list(offset)}));}}
  }
  async function create(){
    ++seq;clearNode(main);
    const panel=el('div',{className:'bank-form-layout'});main.append(panel);
    let accounts;
    try{accounts=await accountsService.getAllAccounts()}catch(e){panel.append(errorState({title:'Unable to load accounts',message:e.message,onRetry:create}));return;}
    const type=select(kinds),account=select([['','No specific account'],...accounts.map(a=>[String(a.account_id),accountLabel(a)])]);
    const query=new URLSearchParams(location.search);
    if(query.get('new')==='contact')type.value='CONTACT_UPDATE';
    const preferred=query.get('account');
    if(preferred&&accounts.some(a=>String(a.account_id)===preferred)) account.value=preferred;
    const description=textarea({maxlength:500,required:true,placeholder:'Describe what you need, without passwords, PINs or OTPs.'});
    const error=errorBox(),submit=btn('Submit request',send,true);
    const form=el('section',{className:'card bank-panel bank-form',children:[sectionTitle('New service request'),field('Request type',type),field('Related account',account,'Required for cheque book and transaction enquiries.'),field('Description',description,'5–500 characters. Do not include secret banking credentials.'),error,el('div',{className:'bank-actions',children:[btn('Cancel',()=>{if(readPending()){error.textContent='Please retry the unconfirmed submission first.';return;}list()}),submit]})]});
    panel.append(form,el('aside',{className:'card bank-panel help-panel',children:[el('h3',{text:'What happens next'}),el('ol',{children:[el('li',{text:'The request appears in the officer queue.'}),el('li',{text:'An officer reviews the details.'}),el('li',{text:'Track the status and read their response here.'})]}),el('p',{text:'Requests are recorded for review; physical cheque-book dispatch and automatic contact changes are not connected.'})]}));
    let payload=readPending();
    if(payload){type.value=payload.kind;account.value=String(payload.account_id||'');description.value=payload.description;type.disabled=account.disabled=description.disabled=true;submit.textContent='Retry submission';error.textContent='Previous submission was not confirmed. Retry with the original request ID.';}
    async function send(){
      error.textContent='';const desc=description.value.trim();
      if(!payload&&desc.length<5){error.textContent='Enter at least five characters.';description.focus();return;}
      if(!payload&&['CHEQUE_BOOK','TRANSACTION_QUERY'].includes(type.value)&&!account.value){error.textContent='Select the related account.';account.focus();return;}
      if(!payload)payload={kind:type.value,account_id:account.value?Number(account.value):null,description:desc,client_request_id:crypto.randomUUID()};
      sessionStorage.setItem(pendingKey,JSON.stringify(payload));
      submit.disabled=true;type.disabled=account.disabled=description.disabled=true;
      try{const r=await bankingService.createRequest(payload);sessionStorage.removeItem(pendingKey);showToast('Request SR-'+r.request_id+' submitted','success');await list();}
      catch(e){error.textContent=e.status&&e.status<500?e.message:'Could not confirm submission. Retry the same request.';
        if(e.status&&[400,404,409,422].includes(e.status)){payload=null;sessionStorage.removeItem(pendingKey);type.disabled=account.disabled=description.disabled=false;}
        submit.disabled=false;submit.textContent=payload?'Retry submission':'Submit request';}
    }
  }
  function view(r){
    ++seq;clearNode(main);
    const panel=el('section',{className:'card bank-panel bank-record'});
    panel.append(sectionTitle('Request SR-'+r.request_id,statusChip(r.status)),
      detailRows([[...(customer?[]:['Customer',r.customer_name+' · '+r.customer_number])].filter(Boolean),['Type',kindName(r.kind)],['Account',r.account_last4?'•••• '+r.account_last4:'Not specified'],['Submitted',formatDate(r.created_at)],['Last updated',formatDate(r.updated_at)]].filter(a=>a.length===2)),
      el('h3',{text:'Request description'}),el('p',{className:'bank-prose',text:r.description}),
      el('h3',{text:'Officer response'}),el('p',{className:'bank-prose',text:r.officer_note||'No response yet.'}));
    const back=btn('Back to requests',()=>list());panel.append(back);main.append(panel);
    if(officer&&['SUBMITTED','IN_REVIEW'].includes(r.status)){
      const options=r.status==='SUBMITTED'?[['IN_REVIEW','Start review'],['REJECTED','Reject request']]:[['RESOLVED','Resolve request'],['REJECTED','Reject request']];
      const status=select(options),note=textarea({maxlength:500,required:true,placeholder:'Explain the decision to the customer.'}),error=errorBox();
      const save=btn('Save status',async()=>{
        if(note.value.trim().length<5){error.textContent='Enter a response of at least five characters.';return;}
        if(!await confirmDialog({title:'Update service request?',content:'Your response will be visible to the customer.',confirmText:'Save response'}))return;
        save.disabled=true;
        try{await bankingService.decideRequest(r.request_id,{status:status.value,officer_note:note.value.trim()});showToast('Request updated','success');list();}
        catch(e){error.textContent=e.message;save.disabled=false;}
      },true);
      main.append(el('section',{className:'card bank-panel bank-form',children:[sectionTitle('Process request'),field('Next status',status),field('Response to customer',note,'Only mark resolved once the request has been handled.'),error,save]}));
    }
  }
  if(customer&&(readPending()||new URLSearchParams(location.search).has("account")||new URLSearchParams(location.search).has("new"))) create();else list();
}
