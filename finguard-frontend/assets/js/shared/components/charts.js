/**
 * @file charts.js
 * @description Accessible Inline SVG Charts Component.
 * Produces horizontal bars and 7-day velocity charts with text alternatives for screen readers.
 */

import { el } from '../utils/dom.js';

/**
 * Render horizontal bars chart.
 * @param {Object} options
 * @param {string} options.title
 * @param {Record<string, number>} options.data - e.g. { ACTIVE: 12, FROZEN: 2, CLOSED: 1 }
 * @param {Record<string, string>} [options.colors]
 * @param {boolean} [options.loading=false]
 * @returns {HTMLElement}
 */
export function renderHorizontalBars({ title, data = {}, colors = {}, loading = false }) {
  const card = el('div', { className: 'card', attrs: { role: 'region', 'aria-label': title } });

  const header = el('div', {
    className: 'card-header',
    children: [el('h3', { className: 'card-title', text: title })]
  });
  card.appendChild(header);

  const body = el('div', { className: 'card-body' });

  if (loading) {
    body.appendChild(el('div', { className: 'skeleton', attrs: { style: 'height: 120px; width: 100%;' } }));
    card.appendChild(body);
    return card;
  }

  const entries = Object.entries(data);
  const total = entries.reduce((sum, [, count]) => sum + (Number(count) || 0), 0);

  if (entries.length === 0 || total === 0) {
    body.appendChild(el('div', {
      className: 'card-empty',
      text: 'No data recorded yet'
    }));
    card.appendChild(body);
    return card;
  }

  const defaultColor = 'var(--primary)';
  const barsContainer = el('div', { attrs: { style: 'display: flex; flex-direction: column; gap: 0.75rem;' } });

  // Accessible data table for screen readers
  const srTable = el('table', {
    className: 'sr-only',
    attrs: { 'aria-label': `${title} Data Table` },
    children: [
      el('caption', { text: title }),
      el('thead', {
        children: [
          el('tr', {
            children: [
              el('th', { text: 'Category' }),
              el('th', { text: 'Count' }),
              el('th', { text: 'Percentage' })
            ]
          })
        ]
      }),
      el('tbody', {
        children: entries.map(([category, count]) => {
          const pct = Math.round((count / total) * 100);
          return el('tr', {
            children: [
              el('td', { text: category }),
              el('td', { text: String(count) }),
              el('td', { text: `${pct}%` })
            ]
          });
        })
      })
    ]
  });
  body.appendChild(srTable);

  for (const [key, count] of entries) {
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    const color = colors[key] || defaultColor;

    const barRow = el('div', {
      children: [
        el('div', {
          attrs: { style: 'display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px;' },
          children: [
            el('span', { text: key.replace(/_/g, ' ') }),
            el('span', { text: `${count} (${pct}%)`, attrs: { style: 'font-weight: 600;' } })
          ]
        }),
        el('div', {
          attrs: { style: 'height: 8px; background: var(--border-color); border-radius: var(--radius-full); overflow: hidden;' },
          children: [
            el('div', {
              attrs: {
                style: `height: 100%; width: ${pct}%; background-color: ${color}; border-radius: var(--radius-full); transition: width 0.3s ease;`
              }
            })
          ]
        })
      ]
    });
    barsContainer.appendChild(barRow);
  }

  body.appendChild(barsContainer);
  card.appendChild(body);
  return card;
}

/**
 * Render a small 7-day velocity bar chart using inline SVG.
 * @param {Object} options
 * @param {string} options.title
 * @param {Array<{ date: string, count: number }>} options.data
 * @param {boolean} [options.loading=false]
 * @returns {HTMLElement}
 */
export function render7DayBarChart({ title, data = [], loading = false }) {
  const card = el('div', { className: 'card', attrs: { role: 'region', 'aria-label': title } });

  const header = el('div', {
    className: 'card-header',
    children: [el('h3', { className: 'card-title', text: title })]
  });
  card.appendChild(header);

  const body = el('div', { className: 'card-body' });

  if (loading) {
    body.appendChild(el('div', { className: 'skeleton', attrs: { style: 'height: 140px; width: 100%;' } }));
    card.appendChild(body);
    return card;
  }

  const items = Array.isArray(data) ? data : [];
  const maxCount = Math.max(...items.map(d => d.count || 0), 1);

  // Accessible screen reader table alternative
  const srTable = el('table', {
    className: 'sr-only',
    attrs: { 'aria-label': `${title} Data Table` },
    children: [
      el('caption', { text: title }),
      el('thead', {
        children: [
          el('tr', {
            children: [
              el('th', { text: 'Date' }),
              el('th', { text: 'Count' })
            ]
          })
        ]
      }),
      el('tbody', {
        children: items.map(d => el('tr', {
          children: [
            el('td', { text: d.date }),
            el('td', { text: String(d.count) })
          ]
        }))
      })
    ]
  });
  body.appendChild(srTable);

  // SVG Chart
  const svgWidth = 420;
  const svgHeight = 130;
  const barWidth = 32;
  const gap = (svgWidth - items.length * barWidth) / (items.length + 1);

  let svgHtml = `<svg viewBox="0 0 ${svgWidth} ${svgHeight}" width="100%" height="${svgHeight}" aria-hidden="true">`;

  items.forEach((item, idx) => {
    const x = Math.round(gap + idx * (barWidth + gap));
    const h = Math.round(((item.count || 0) / maxCount) * 80);
    const y = 95 - h;
    const shortDate = (item.date || '').slice(5); // MM-DD

    svgHtml += `
      <rect x="${x}" y="${y}" width="${barWidth}" height="${h}" rx="3" fill="var(--primary)" />
      <text x="${x + barWidth / 2}" y="${y - 4}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--text-main)">${item.count || 0}</text>
      <text x="${x + barWidth / 2}" y="115" text-anchor="middle" font-size="10" fill="var(--text-muted)">${shortDate}</text>
    `;
  });
  svgHtml += `</svg>`;

  const chartWrapper = el('div', {
    html: svgHtml,
    attrs: { style: 'overflow-x: auto;' }
  });
  body.appendChild(chartWrapper);
  card.appendChild(body);

  return card;
}
