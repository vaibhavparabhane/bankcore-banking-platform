import { apiRequest } from '../shared/api.js';
const query = o => new URLSearchParams(Object.entries(o).filter(([,v])=>v!==''&&v!=null)).toString();
export const bankingService = {
  activity:()=>apiRequest('/dashboard/recent-activity'),
  statement:(id,filters={})=>apiRequest(`/accounts/${id}/statement?${query(filters)}`),
  cash:body=>apiRequest('/accounts/cash/post',{method:'POST',body:JSON.stringify(body)}),
  requests:(filters={})=>apiRequest('/service-requests?'+query(filters)),
  createRequest:body=>apiRequest('/service-requests',{method:'POST',body:JSON.stringify(body)}),
  decideRequest:(id,body)=>apiRequest('/service-requests/'+id,{method:'PATCH',body:JSON.stringify(body)}),
  audit:(filters={})=>apiRequest('/audit?'+query(filters))
};
