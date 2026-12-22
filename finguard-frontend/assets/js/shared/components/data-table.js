/**
 * @file data-table.js
 * @description Accessible Data Table Component returning DOM node.
 * Supports sortable columns, loading skeleton, empty states, error handling,
 * responsive low-priority column hiding, and stacked mobile cards.
 */

import { el } from '../utils/dom.js';

/**
 * Render a data table.
 * @param {Object} options
 * @param {Array<{ key: string, label: string, sortable?: boolean, render?: (row: Object) => HTMLElement|string, align?: string, numeric?: boolean, lowPriority?: boolean, isActions?: boolean, width?: string, minWidth?: string }>} options.columns
 * @param {Array<Object>} options.data
 * @param {string} [options.sortField]
 * @param {'asc'|'desc'} [options.sortDir='asc']
 * @param {Function} [options.onSort]
 * @param {Function} [options.onRowClick]
 * @param {Function} [options.rowClassName]
 * @param {boolean} [options.loading=false]
 * @param {string} [options.emptyMessage='No records found.']
 * @param {HTMLElement} [options.emptyAction=null]
 * @param {string} [options.errorMessage=null]
 * @param {Function} [options.onRetry=null]
 * @returns {HTMLElement}
 */
export function dataTable({
  columns,
  data = [],
  sortField = '',
  sortDir = 'asc',
  onSort = null,
  onRowClick = null,
  rowClassName = null,
  loading = false,
  emptyMessage = 'No records found.',
  emptyAction = null,
  errorMessage = null,
  onRetry = null
}) {
  const container = el('div', { className: 'table-scroll-container' });
  const table = el('table', { className: 'users-table' });

  // Colgroup for fixed/sensible column widths
  if (columns.some(c => c.width || c.minWidth)) {
    const colgroup = el('colgroup');
    for (const col of columns) {
      const colEl = el('col');
      if (col.width) colEl.style.width = col.width;
      if (col.minWidth) colEl.style.minWidth = col.minWidth;
      colgroup.appendChild(colEl);
    }
    table.appendChild(colgroup);
  }

  // 1. Thead
  const thead = el('thead');
  const trHead = el('tr');

  for (const col of columns) {
    const isSorted = sortField === col.key;
    const isActions = col.isActions || col.key === 'actions';
    const thClasses = [];
    if (col.sortable) thClasses.push('is-sortable');
    if (col.numeric) thClasses.push('col-num');
    if (col.lowPriority) thClasses.push('col-low-priority');
    if (isActions) thClasses.push('col-actions');

    const thAttrs = {
      scope: 'col'
    };
    const styles = [];
    if (col.align) styles.push(`text-align: ${col.align}`);
    else if (col.numeric || isActions) styles.push('text-align: right');
    if (col.width) styles.push(`width: ${col.width}`);
    if (col.minWidth) styles.push(`min-width: ${col.minWidth}`);

    if (col.sortable) {
      thAttrs['aria-sort'] = isSorted ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      thAttrs.tabindex = '0';
      styles.push('cursor: pointer', 'user-select: none');
    }
    if (styles.length > 0) {
      thAttrs.style = styles.join('; ') + ';';
    }

    const thChildren = [el('span', { text: col.label })];
    if (col.sortable) {
      thChildren.push(el('span', {
        className: 'sort-icon',
        text: isSorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕',
        attrs: { 'aria-hidden': 'true' }
      }));
    }

    const thEvents = col.sortable && onSort ? {
      click: () => onSort(col.key),
      keydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSort(col.key);
        }
      }
    } : null;

    const th = el('th', {
      className: thClasses.join(' '),
      attrs: thAttrs,
      children: thChildren,
      on: thEvents
    });
    trHead.appendChild(th);
  }
  thead.appendChild(trHead);
  table.appendChild(thead);

  // 2. Tbody
  const tbody = el('tbody');

  if (loading) {
    for (let i = 0; i < 5; i++) {
      const skeletonRow = el('tr');
      for (const col of columns) {
        const tdClasses = [];
        if (col.lowPriority) tdClasses.push('col-low-priority');
        if (col.isActions || col.key === 'actions') tdClasses.push('col-actions');
        skeletonRow.appendChild(el('td', {
          className: tdClasses.join(' '),
          attrs: { 'data-label': col.label },
          children: [el('div', { className: 'skeleton', attrs: { style: 'height: 18px; width: 75%;' } })]
        }));
      }
      tbody.appendChild(skeletonRow);
    }
  } else if (errorMessage) {
    const errRow = el('tr', {
      children: [
        el('td', {
          attrs: { colspan: columns.length, style: 'text-align: center; padding: 2.5rem 1rem;' },
          children: [
            el('p', { text: errorMessage, attrs: { style: 'color: var(--danger-text); font-weight: 600; margin-bottom: 0.75rem;' } }),
            onRetry ? el('button', {
              className: 'btn btn-secondary btn-sm',
              text: 'Retry',
              attrs: { type: 'button' },
              on: { click: onRetry }
            }) : null
          ].filter(Boolean)
        })
      ]
    });
    tbody.appendChild(errRow);
  } else if (!data || data.length === 0) {
    const emptyRow = el('tr', {
      children: [
        el('td', {
          attrs: { colspan: columns.length, style: 'text-align: center; padding: 2.5rem 1rem; color: var(--text-muted);' },
          children: [
            el('p', { text: emptyMessage, attrs: { style: emptyAction ? 'margin-bottom: 0.75rem;' : 'margin: 0;' } }),
            emptyAction || null
          ].filter(Boolean)
        })
      ]
    });
    tbody.appendChild(emptyRow);
  } else {
    for (const row of data) {
      const extraClass = rowClassName ? (rowClassName(row) || '') : '';
      const trClasses = [];
      if (onRowClick) trClasses.push('clickable-row');
      if (extraClass) trClasses.push(extraClass);

      const tr = el('tr', {
        className: trClasses.join(' '),
        attrs: onRowClick ? { tabindex: '0' } : {},
        on: onRowClick ? { click: e => { if(!e.target.closest('button,a,input,select')) onRowClick(row); }, keydown: e => { if (e.target===tr && ['Enter',' '].includes(e.key)) { e.preventDefault(); onRowClick(row); } } } : null
      });

      for (const col of columns) {
        const isActions = col.isActions || col.key === 'actions';
        const tdClasses = [];
        if (col.numeric) tdClasses.push('col-num');
        if (col.lowPriority) tdClasses.push('col-low-priority');
        if (isActions) tdClasses.push('col-actions');

        let cellContent;
        if (col.render) {
          cellContent = col.render(row);
        } else {
          cellContent = String(row[col.key] ?? '—');
        }

        const tdAttrs = { 'data-label': col.label };
        if (col.align) tdAttrs.style = `text-align: ${col.align};`;

        const td = el('td', {
          className: tdClasses.join(' '),
          attrs: tdAttrs
        });

        if (cellContent instanceof Node) {
          td.appendChild(cellContent);
        } else {
          td.textContent = String(cellContent);
        }

        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
  }

  table.appendChild(tbody);
  container.appendChild(table);
  return container;
}
