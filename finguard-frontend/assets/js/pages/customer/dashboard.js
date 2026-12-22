/** Retail banking home. Balances and recent activity come from real backend data. */
import {dashboardService} from '../../services/dashboard.js';
import {bankingService} from '../../services/banking.js';
import {el,clearNode} from '../../shared/utils/dom.js';
import {formatINR,formatDate,formatCurrentTime,maskAccountNumber, moneyPaise } from '../../shared/utils/formatters.js';
import {pageHeader,statusChip,errorState} from '../../shared/components/index.js';
import {bankIcon,btn,link,sectionTitle,actionTile,blank,detailRows} from '../../shared/components/bank-ui.js';

export async function mount(container,{user}){
  let summary=null, activity=null, activityError=null,lastUpdated=null;
  let hidden=sessionStorage.getItem('finguard_hide_balance')==='true';
  const header=el('div'),body=el('div');
  container.append(header,body);
  function render(){
    clearNode(header);clearNode(body);
    const name=(summary?.name||user.name||'').trim();
    const firstName=name.split(/\s+/)[0];
    header.append(pageHeader({title:firstName?'Welcome, '+firstName:'Welcome to BankCore',description:lastUpdated?'Your personal banking overview · Updated '+lastUpdated:'Your personal banking overview',actions:btn('Refresh',load)}));
    if(!summary){body.append(el('div',{className:'bank-skeleton skeleton',attrs:{style:'height:220px'}}));return;}
    const accounts=summary.accounts||[],active=accounts.filter(a=>a.status==='ACTIVE');
    const balance = el('section',{className:'balance-overview',children:[
      el('div',{className:'balance-overview-top',children:[el('span',{text:'Total account balance'}),btn(hidden?'Show balance':'Hide balance',()=>{hidden=!hidden;sessionStorage.setItem('finguard_hide_balance',String(hidden));render()})]}),
      el('h2',{text:hidden?'₹ ••••••••':formatINR(summary.total_balance)}),
      el('p',{text:`${accounts.length} accounts · ${active.length} active`}),
      el('div',{className:'balance-overview-footer',children:[link('Transfer funds','/customer/transfer.html',true),link('View accounts','/customer/accounts.html')]})
    ]});
    const quick=el('section',{className:'card bank-panel quick-panel',children:[sectionTitle('Quick banking'),el('div',{className:'quick-grid',children:[
      actionTile('Fund transfer','Between your accounts','/customer/transfer.html','transfer'),
      actionTile('Statements','Review and export activity','/customer/statements.html','statement'),
      actionTile('Service requests','Request help and track replies','/customer/requests.html','support'),
      actionTile('Profile & security','Contact information and KYC','/customer/profile.html','shield')
    ]})]});
    body.append(el('div',{className:'bank-overview-grid',children:[balance,quick]}));
    const accountSection=el('section',{className:'card bank-panel',children:[sectionTitle('My accounts',link('View all','/customer/accounts.html'))]});
    if(!accounts.length)accountSection.append(blank('No linked accounts','Contact your officer to open a savings or current account.'));
    else accounts.slice(0,4).forEach(a=>{
      accountSection.append(el('div',{className:'bank-account-row',children:[
        el('div',{className:'bank-account-info',children:[bankIcon('account'),el('div',{children:[el('strong',{text:a.nickname||a.type+' account'}),el('p',{text:maskAccountNumber(a.masked_number)})]})]}),
        statusChip(a.status),
        el('div',{className:'bank-account-money',children:[el('strong',{text:hidden?'₹ ••••••':formatINR(a.balance)}),el('small',{text:'Balance'})]}),
        link('Statement','/customer/statements.html?account='+a.account_id)
      ]}));
    });
    const recent=el('section',{className:'card bank-panel',children:[sectionTitle('Recent transactions',link('View statements','/customer/statements.html'))]});
    if(hidden)recent.append(blank('Transaction amounts are hidden','Show balances to see recent activity.'));
    else if(activityError)recent.append(errorState({title:'Recent activity unavailable',message:activityError,onRetry:load}));
    else if(activity===null)recent.append(el('p',{text:'Loading transactions…'}));
    else if(!activity.length)recent.append(blank('No posted transactions yet','New ledger activity will appear here.'));
    else activity.slice(0,6).forEach(t=>recent.append(el('div',{className:'bank-activity-row',children:[
      bankIcon(moneyPaise(t.delta)>0n?'down':'up'),
      el('div',{className:'bank-activity-info',children:[el('strong',{text:t.description||t.txn_type}),el('p',{text:formatDate(t.created_at)+' · •••• '+t.account_last4})]}),
      el('strong',{className:moneyPaise(t.delta)>0n?'money-credit':'money-debit',text:(moneyPaise(t.delta)>0n?'+':'')+formatINR(t.delta)})
    ]})));
    body.append(el('div',{className:'bank-dashboard-columns',children:[accountSection,recent]}));
    const profile=el('section',{className:'card bank-panel profile-strip',children:[
      bankIcon('shield'),el('div',{children:[el('strong',{text:'Customer profile'}),el('p',{text:`Customer ID: ${summary.customer_number||'—'} · KYC: ${summary.kyc_status||'Unknown'}`})]}),link('Manage profile','/customer/profile.html')
    ]});
    body.append(profile);
  }
  async function load(){
    render();activity=null;activityError=null;
    try{summary=await dashboardService.getSummary();lastUpdated=formatCurrentTime(new Date());render();}
    catch(e){clearNode(body);body.append(errorState({title:'Unable to load banking overview',message:e.message,onRetry:load}));return;}
    try{activity=await bankingService.activity();}catch(e){activityError=e.message||'Unable to load recent transactions.';}
    render();
  }
  await load();
}
