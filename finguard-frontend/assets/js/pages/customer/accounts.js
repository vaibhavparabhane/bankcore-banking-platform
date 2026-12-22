/** Customer account directory: status filters, exact balance overview and context actions. */
import {accountsService} from '../../services/accounts.js';
import {el,clearNode} from '../../shared/utils/dom.js';
import {formatINR,formatCurrentTime,formatShortDate,maskAccountNumber,moneyPaise} from '../../shared/utils/formatters.js';
import {pageHeader,errorState,statusChip,pagination} from '../../shared/components/index.js';
import {bankIcon,btn,link,blank,detailRows,input,select} from '../../shared/components/bank-ui.js';

const typeOf=a=>String(a.account_type||a.type||'').toUpperCase();
const statusOf=a=>String(a.status||'').toUpperCase();
const accountName=a=>a.nickname|| (typeOf(a)==='SAVINGS'?'Savings account':typeOf(a)==='CURRENT'?'Current account':'Bank account');
const masked=a=>maskAccountNumber(a.account_number||a.masked_number);
export const mayTransfer=a=>statusOf(a)==='ACTIVE'&&a.is_active===true;
export function filterAccountDirectory(accounts,{status='ALL',type='',search=''}={}){
  const q=search.trim().toLowerCase();
  return accounts.filter(a=>(status==='ALL'||statusOf(a)===status)&&(!type||typeOf(a)===type)&&(!q||[accountName(a),masked(a),typeOf(a)].some(v=>v.toLowerCase().includes(q))));
}
export function totalRecordedBalance(accounts){
  const cents=accounts.reduce((sum,a)=>sum+moneyPaise(a.balance),0n);
  const abs=cents<0n?-cents:cents;
  return (cents<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
}

export async function mount(container){
  clearNode(container);
  const state={status:'ACTIVE',type:'',search:'',page:1};
  let accounts=[],selected=null,hidden=false,view='list',lastUpdated='',loading=true,loadError=null;
  try{hidden=sessionStorage.getItem('finguard_hide_balance')==='true';view=sessionStorage.getItem('bankcore_account_view')==='cards'?'cards':'list';}catch{}
  const limit=10;
  const money=a=>hidden?'₹••••••':formatINR(a);
  const summary=el('div',{className:'account-directory-summary'});
  const tabs=el('div',{className:'account-directory-tabs',attrs:{role:'group','aria-label':'Filter by account status'}});
  const result=el('div',{className:'account-directory-results'});
  const detail=el('aside',{className:'card account-directory-detail',attrs:{'aria-label':'Selected account details'}});
  const match=el('span',{className:'account-directory-count',attrs:{'aria-live':'polite'}});
  const search=input('search',{placeholder:'Nickname or last 4 digits','aria-label':'Search accounts'});
  const type=select([['','All account types'],['SAVINGS','Savings'],['CURRENT','Current']],{'aria-label':'Account type'});
  const time=el('span',{className:'account-directory-count'});
  const refresh=btn('Refresh',load);
  const listBtn=btn('List',()=>changeView('list'));
  const cardsBtn=btn('Cards',()=>changeView('cards'));
  const controls=el('div',{className:'account-directory-tools',children:[search,type,el('div',{className:'account-view-switch',attrs:{role:'group','aria-label':'Account display'},children:[listBtn,cardsBtn]})]});
  const directory=el('section',{className:'card account-directory',children:[tabs,controls,match,result]});
  container.append(pageHeader({title:'My accounts',description:'Manage your savings and current accounts, all in one place.',actions:[time,refresh]}),summary,el('div',{className:'account-directory-layout',children:[directory,detail]}));
  search.addEventListener('input',()=>{state.search=search.value;state.page=1;render();});
  type.addEventListener('change',()=>{state.type=type.value;state.page=1;render();});
  function changeView(next){view=next;try{sessionStorage.setItem('bankcore_account_view',next);}catch{}render();}
  function choose(a){selected=String(a.account_id);render();detail.focus({preventScroll:true});if(window.matchMedia("(max-width:1230px)").matches)detail.scrollIntoView({block:"start",behavior:"auto"});}
  detail.tabIndex=-1;
  function changeStatus(status){state.status=status;state.page=1;render();}
  function actionLinks(a){
    const id=encodeURIComponent(String(a.account_id));
    return [link('View statement','/customer/statements.html?account='+id,true),
      mayTransfer(a)&&accounts.filter(mayTransfer).length>=2?link('Transfer funds','/customer/transfer.html?from='+id):null,
      link('Request assistance','/customer/requests.html?account='+id)].filter(Boolean);
  }
  function renderSummary(){
    clearNode(summary);
    if(loading||loadError)return;
    const active=accounts.filter(mayTransfer);
    const frozen=accounts.filter(a=>statusOf(a)==='FROZEN');
    const toggle=btn(hidden?'Show balances':'Hide balances',()=>{hidden=!hidden;try{sessionStorage.setItem('finguard_hide_balance',String(hidden));}catch{}render();});
    toggle.setAttribute('aria-pressed',String(hidden));
    const tile=(caption,value,note,extra=null)=>el('section',{className:'card account-directory-stat',children:[el('div',{className:'directory-stat-top',children:[el('span',{text:caption}),extra].filter(Boolean)}),el('strong',{text:value}),el('small',{text:note})]});
    summary.append(tile('Total recorded balance',money(totalRecordedBalance(accounts)),'Includes all your accounts',toggle),tile('Active accounts',String(active.length),'Savings and current accounts'),tile('Restricted accounts',String(frozen.length),'Frozen accounts'));
  }
  function renderDetail(a){
    clearNode(detail);
    if(!a){detail.append(blank('Account details','Select an account to see its balance, status and available actions.'));return;}
    detail.append(el('div',{className:'directory-detail-heading',children:[bankIcon('account'),statusChip(a.status)]}),el('h2',{text:accountName(a)}),el('p',{className:'directory-muted',text:masked(a)}),el('div',{className:'directory-detail-balance',children:[el('span',{text:'Recorded balance'}),el('strong',{text:money(a.balance)})]}),detailRows([['Account type',typeOf(a)==='SAVINGS'?'Savings':typeOf(a)==='CURRENT'?'Current':typeOf(a)],['Opened',formatShortDate(a.created_at)],['Currency','INR'],['Status',statusChip(a.status)]]),el('div',{className:'directory-detail-actions',children:actionLinks(a)}));
    if(!mayTransfer(a)) detail.append(el('p',{className:'directory-muted',text:'Transfers are unavailable for this account. Statements remain accessible.'}));
    else if(accounts.filter(mayTransfer).length<2) detail.append(el('p',{className:'directory-muted',text:'Own-account transfers require two active accounts.'}));
  }
  function render(){
    renderSummary();
    clearNode(tabs);clearNode(result);
    const statuses=[['ACTIVE','Active'],['FROZEN','Frozen'],['CLOSED','Closed'],['ALL','All accounts']];
    statuses.forEach(([id,label])=>{
      const count=accounts.filter(a=>id==='ALL'||statusOf(a)===id).length;
      tabs.append(el('button',{className:'directory-tab'+(state.status===id?' selected':''),text:label+(loading||loadError?'':' ('+count+')'),attrs:{type:'button','aria-pressed':String(state.status===id)},on:{click:()=>changeStatus(id)}}));
    });
    [listBtn,cardsBtn].forEach((button,i)=>{const on=view===(i===0?'list':'cards');button.classList.toggle('selected',on);button.setAttribute('aria-pressed',String(on));});
    if(loading){match.textContent='Loading your accounts…';result.append(el('div',{className:'bank-empty',text:'Retrieving account records…',attrs:{role:'status'}}));renderDetail(null);return;}
    if(loadError){match.textContent='Accounts unavailable';result.append(errorState({title:'Unable to load accounts',message:loadError,onRetry:load}));renderDetail(null);return;}
    const found=filterAccountDirectory(accounts,state);
    match.textContent=found.length+' matching account'+(found.length===1?'':'s');
    const totalPages=Math.max(1,Math.ceil(found.length/limit));state.page=Math.min(state.page,totalPages);
    const shown=found.slice((state.page-1)*limit,state.page*limit);
    if(!shown.some(a=>String(a.account_id)===selected))selected=shown[0]?String(shown[0].account_id):null;
    const current=shown.find(a=>String(a.account_id)===selected);
    renderDetail(current);
    if(!shown.length){result.append(blank(accounts.length?'No accounts match':'No accounts yet',accounts.length?'Try another status or clear the search and type filters.':'Contact your bank officer to open an account.'));return;}
    const accountSelect=a=>el('button',{className:'directory-account-name',attrs:{type:'button','aria-pressed':String(String(a.account_id)===selected)},on:{click:()=>choose(a)},children:[el('strong',{text:accountName(a)}),el('span',{text:masked(a)})]});
    if(view==='list'){
      const headers=['Account','Type','Status','Recorded balance',''];
      const table=el('table',{className:'bank-table directory-table',children:[el('thead',{children:[el('tr',{children:headers.map(h=>el('th',{text:h,attrs:{scope:'col'}}))})]}),el('tbody',{children:shown.map(a=>el('tr',{className:String(a.account_id)===selected?'directory-row-selected':'',children:[el('td',{children:[accountSelect(a)]}),el('td',{text:typeOf(a)==='SAVINGS'?'Savings':typeOf(a)==='CURRENT'?'Current':typeOf(a)}),el('td',{children:[statusChip(a.status)]}),el('td',{className:'directory-money-cell',text:money(a.balance)}),el('td',{children:[el('button',{className:'btn btn-secondary btn-sm directory-detail-button',text:'Details',attrs:{type:'button','aria-label':'Details for '+accountName(a)},on:{click:()=>choose(a)}})]})]}))})]});
      result.append(el('div',{className:'bank-table-wrap',children:[table]}));
    }else{
      result.append(el('div',{className:'directory-card-grid',children:shown.map(a=>el('article',{className:'directory-mini-card'+(String(a.account_id)===selected?' selected':''),children:[el('div',{className:'directory-card-heading',children:[accountSelect(a),statusChip(a.status)]}),el('p',{className:'directory-muted',text:'Recorded balance'}),el('strong',{className:'directory-card-balance',text:money(a.balance)}),el('div',{className:'directory-mini-actions',children:[btn('Details',()=>choose(a)),link('Statement','/customer/statements.html?account='+encodeURIComponent(a.account_id))]})]}))}));
    }
    result.append(pagination({page:state.page,totalPages,totalItems:found.length,limit,onPageChange:p=>{state.page=p;render();}}));
  }
  async function load(){
    loading=true;loadError=null;refresh.disabled=true;render();
    try{accounts=await accountsService.getAllAccounts();totalRecordedBalance(accounts);lastUpdated=formatCurrentTime();time.textContent='Updated '+lastUpdated;}
    catch(e){loadError=e.message||'Please try again.';accounts=[];time.textContent='';}
    finally{loading=false;refresh.disabled=false;render();}
  }
  await load();
}
