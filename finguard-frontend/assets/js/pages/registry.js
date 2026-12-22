/**
 * @file registry.js
 * @description Central Page Registry & Role Navigation Configuration for BankCore Banking.
 * Maps data-page IDs to allowed roles, page titles, and modular page loader functions.
 */

export const ROLE_MENUS = {
  ADMIN: [
    { label: 'Overview', path: '/admin/dashboard.html', icon: 'dashboard', pageId: 'admin-dashboard' },
    { label: 'Users', path: '/admin/users.html', icon: 'users', pageId: 'admin-users' },
    { label: 'Customers', path: '/admin/customers.html', icon: 'customers', pageId: 'admin-customers' },
    { label: 'Accounts', path: '/admin/accounts.html', icon: 'accounts', pageId: 'admin-accounts' },
    {label:'Statements',path:'/admin/statements.html',icon:'statement',pageId:'admin-statements'},
    {label:'Service requests',path:'/admin/requests.html',icon:'support',pageId:'admin-requests'},
    {label:'Audit activity',path:'/admin/audit.html',icon:'shield',pageId:'admin-audit'}
  ],
  BANK_OFFICER: [
    { label: 'Branch overview', path: '/officer/dashboard.html', icon: 'dashboard', pageId: 'officer-dashboard' },
    { label: 'Customers', path: '/officer/customers.html', icon: 'customers', pageId: 'officer-customers' },
    { label: 'Accounts', path: '/officer/accounts.html', icon: 'accounts', pageId: 'officer-accounts' },
    {label:'Cash counter',path:'/officer/cash.html',icon:'cash',pageId:'officer-cash'},
    {label:'Statements',path:'/officer/statements.html',icon:'statement',pageId:'officer-statements'},
    {label:'Service queue',path:'/officer/requests.html',icon:'support',pageId:'officer-requests'}
  ],
  CUSTOMER: [
    { label: 'Overview', path: '/customer/dashboard.html', icon: 'dashboard', pageId: 'customer-dashboard' },
    { label: 'My Accounts', path: '/customer/accounts.html', icon: 'accounts', pageId: 'customer-accounts' },
    { label: 'Fund transfer', path: '/customer/transfer.html', icon: 'transfer', pageId: 'customer-transfer' },
    {label:'Statements',path:'/customer/statements.html',icon:'statement',pageId:'customer-statements'},
    {label:'Service requests',path:'/customer/requests.html',icon:'support',pageId:'customer-requests'},
    { label: 'Profile & Security', path: '/customer/profile.html', icon: 'profile', pageId: 'customer-profile' }
  ]
};

export const PAGE_REGISTRY = {
  'customer-statements': {title:'Statements',roles:['CUSTOMER'],load:()=>import('./shared/statements.js')},
  'officer-statements': {title:'Statements',roles:['BANK_OFFICER'],load:()=>import('./shared/statements.js')},
  'admin-statements': {title:'Statements',roles:['ADMIN'],load:()=>import('./shared/statements.js')},
  'customer-requests': {title:'Service requests',roles:['CUSTOMER'],load:()=>import('./shared/requests.js')},
  'officer-requests': {title:'Service queue',roles:['BANK_OFFICER'],load:()=>import('./shared/requests.js')},
  'admin-requests': {title:'Service requests',roles:['ADMIN'],load:()=>import('./shared/requests.js')},
  'admin-audit': {title:'Audit activity',roles:['ADMIN'],load:()=>import('./admin/audit.js')},
  'officer-cash': {title:'Cash counter',roles:['BANK_OFFICER'],load:()=>import('./officer/cash.js')},

  // Customer Area
  'customer-dashboard': {
    title: 'Customer Dashboard',
    roles: ['CUSTOMER'],
    load: () => import('./customer/dashboard.js')
  },
  'customer-accounts': {
    title: 'My Accounts',
    roles: ['CUSTOMER'],
    load: () => import('./customer/accounts.js')
  },
  'customer-transfer': { title: 'Move money', roles: ['CUSTOMER'], load: () => import('./customer/transfer.js') },
  'customer-profile': {
    title: 'Customer Profile',
    roles: ['CUSTOMER'],
    load: () => import('./customer/profile.js')
  },

  // Bank Officer Area
  'officer-dashboard': {
    title: 'Officer Dashboard',
    roles: ['BANK_OFFICER'],
    load: () => import('./officer/dashboard.js')
  },
  'officer-customers': {
    title: 'Customers',
    roles: ['BANK_OFFICER'],
    load: () => import('./officer/customers.js')
  },
  'officer-accounts': {
    title: 'Accounts Ledger',
    roles: ['BANK_OFFICER'],
    load: () => import('./officer/accounts.js')
  },

  // Admin Area
  'admin-dashboard': {
    title: 'Admin Dashboard',
    roles: ['ADMIN'],
    load: () => import('./admin/dashboard.js')
  },
  'admin-users': {
    title: 'User Management',
    roles: ['ADMIN'],
    load: () => import('./admin/users.js')
  },
  'admin-customers': {
    title: 'Customers',
    roles: ['ADMIN'],
    load: () => import('./admin/customers.js')
  },
  'admin-accounts': {
    title: 'Accounts Ledger',
    roles: ['ADMIN'],
    load: () => import('./admin/accounts.js')
  }
};
