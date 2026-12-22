/**
 * @file filter-bar.js
 * @description BankCore Shared Filter Bar Component.
 * Enterprise single-row filter bar with debounced search, immediate dropdown filters,
 * URL query string synchronization, AbortController request cancellation,
 * active filter chips, accessible aria-live result count, and empty-state handling.
 */

import { apiFetch } from './api.js';
import { escapeHtml } from './common.js';

// Global cache for fetched options endpoints so duplicate requests are avoided
const optionsPromiseCache = new Map();

/**
 * Shared FilterBar class.
 */
export class FilterBar {
  /**
   * @param {Object} config
   * @param {HTMLElement|string} config.container - Target DOM element or query selector
   * @param {string} [config.searchPlaceholder='Search...'] - Search input placeholder
   * @param {string} [config.searchAriaLabel] - Accessible aria-label for search
   * @param {{ singular: string, plural: string }} [config.noun={ singular: 'result', plural: 'results' }] - Result count noun
   * @param {Array<Object>} [config.filters=[]] - List of select filter configurations
   * @param {Function} config.onFilterChange - Callback receiving ({ filters, search, signal, page })
   * @param {number} [config.debounceMs=300] - Search input debounce in milliseconds
   */
  constructor(config) {
    this.container = typeof config.container === 'string'
      ? document.querySelector(config.container)
      : config.container;

    if (!this.container) {
      throw new Error(`FilterBar: mount container not found: ${config.container}`);
    }

    this.searchPlaceholder = config.searchPlaceholder || 'Search...';
    this.searchAriaLabel = config.searchAriaLabel || this.searchPlaceholder;
    this.noun = config.noun || { singular: 'result', plural: 'results' };
    this.filterConfigs = config.filters || [];
    this.onFilterChange = config.onFilterChange || (() => {});
    this.debounceMs = config.debounceMs !== undefined ? config.debounceMs : 300;

    this.search = '';
    this.filters = {};
    this.page = 1;
    this.debounceTimer = null;
    this.currentAbortController = null;
    this.optionsData = {};

    // Bind event handlers
    this.handlePopState = this.handlePopState.bind(this);

    this.init();
  }

  /**
   * Initialize state from URL, render template, fetch options, and attach events.
   */
  async init() {
    this.readStateFromUrl();
    this.render();
    this.attachEvents();
    window.addEventListener('popstate', this.handlePopState);

    await this.loadAllOptions();
    this.updateChipsAndClearButton();

    // Trigger initial load with AbortController signal
    this.triggerChange({ pushHistory: false });
  }

  /**
   * Parse query params from current URL and set initial filter values.
   */
  readStateFromUrl() {
    const params = new URLSearchParams(window.location.search);
    this.search = params.get('search') ? params.get('search').trim() : '';
    this.page = parseInt(params.get('page'), 10) || 1;

    this.filters = {};
    this.filterConfigs.forEach(fc => {
      if (params.has(fc.param)) {
        this.filters[fc.param] = params.get(fc.param);
      } else if (fc.default !== undefined) {
        this.filters[fc.param] = fc.default;
      } else {
        this.filters[fc.param] = '';
      }
    });
  }

  /**
   * Render the single horizontal filter row and chips container.
   */
  render() {
    this.container.innerHTML = `
      <div class="filter-bar-wrapper">
        <div class="filter-bar-row" role="search" aria-label="Filter records">
          <!-- Search Box -->
          <div class="filter-search-wrap">
            <label for="filter-search-input" class="sr-only">${escapeHtml(this.searchAriaLabel)}</label>
            <span class="filter-search-icon" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="11" cy="11" r="8"></circle>
                <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
              </svg>
            </span>
            <input
              type="search"
              id="filter-search-input"
              class="filter-search-input"
              placeholder="${escapeHtml(this.searchPlaceholder)}"
              aria-label="${escapeHtml(this.searchAriaLabel)}"
              value="${escapeHtml(this.search)}"
              autocomplete="off"
            />
          </div>

          <!-- Select Filters Group -->
          <div class="filter-selects-group" id="filter-selects-group">
            ${this.filterConfigs.map(fc => `
              <div class="filter-select-wrap" style="position: relative;">
                <label for="filter-select-${fc.param}" class="sr-only">${escapeHtml(fc.label)}</label>
                <select
                  id="filter-select-${fc.param}"
                  class="filter-select"
                  data-param="${escapeHtml(fc.param)}"
                  aria-label="${escapeHtml(fc.label)}"
                >
                  <option value="">Loading ${escapeHtml(fc.label)}...</option>
                </select>
              </div>
            `).join('')}
          </div>

          <!-- Clear Filters Button -->
          <button
            type="button"
            id="filter-btn-clear"
            class="filter-btn-clear"
            aria-label="Clear all applied filters"
            style="display: none;"
          >
            <span aria-hidden="true">✕</span> Clear filters
          </button>

          <!-- Result Count with aria-live -->
          <div
            id="filter-result-count"
            class="filter-result-count"
            aria-live="polite"
            aria-atomic="true"
          >
            —
          </div>
        </div>

        <!-- Removable Active-Filter Chips Row -->
        <div
          id="filter-chips-row"
          class="filter-chips-row"
          role="region"
          aria-label="Active filters"
        ></div>
      </div>
    `;

    this.searchInput = this.container.querySelector('#filter-search-input');
    this.btnClear = this.container.querySelector('#filter-btn-clear');
    this.resultCountEl = this.container.querySelector('#filter-result-count');
    this.chipsRow = this.container.querySelector('#filter-chips-row');
  }

  /**
   * Load options from configured API endpoints.
   */
  async loadAllOptions() {
    const endpointsToFetch = new Set();
    this.filterConfigs.forEach(fc => {
      if (fc.optionsEndpoint) {
        endpointsToFetch.add(fc.optionsEndpoint);
      }
    });

    for (const endpoint of endpointsToFetch) {
      if (!optionsPromiseCache.has(endpoint)) {
        const fetchPromise = apiFetch(endpoint)
          .then(async res => {
            if (!res.ok) {
              throw new Error(`Options fetch failed: ${res.status}`);
            }
            return await res.json();
          })
          .catch(err => {
            // Return null on failure so caller can handle gracefully
            return null;
          });
        optionsPromiseCache.set(endpoint, fetchPromise);
      }
    }

    // Await all options and populate selects
    for (const fc of this.filterConfigs) {
      const select = this.container.querySelector(`#filter-select-${fc.param}`);
      if (!select) continue;

      if (Array.isArray(fc.options)) {
        const allOptionText = fc.allLabel || `All ${fc.label}`;
        let optionsHtml = `<option value="">${escapeHtml(allOptionText)}</option>`;
        fc.options.forEach(opt => {
          const val = typeof opt === 'object' ? opt.value : opt;
          const text = typeof opt === 'object' ? opt.label : opt;
          const isSelected = String(this.filters[fc.param] || '').toLowerCase() === String(val).toLowerCase();
          optionsHtml += `<option value="${escapeHtml(val)}" ${isSelected ? 'selected' : ''}>${escapeHtml(text)}</option>`;
        });
        select.innerHTML = optionsHtml;
        select.disabled = false;
        if (this.filters[fc.param]) {
          select.value = this.filters[fc.param];
        }
        continue;
      }

      if (!fc.optionsEndpoint) {
        select.innerHTML = `<option value="">${escapeHtml(fc.allLabel || `All ${fc.label}`)}</option>`;
        continue;
      }

      const data = await optionsPromiseCache.get(fc.optionsEndpoint);

      if (!data || !data[fc.optionsKey] || !Array.isArray(data[fc.optionsKey])) {
        // Failed or unauthorized (e.g. 403 on options) -> disable select with "Could not load"
        select.innerHTML = '<option value="">Could not load</option>';
        select.disabled = true;
        continue;
      }

      const optionsList = data[fc.optionsKey];
      this.optionsData[fc.param] = optionsList;

      const allOptionText = fc.allLabel || `All ${fc.label}`;
      let optionsHtml = `<option value="">${escapeHtml(allOptionText)}</option>`;

      optionsList.forEach(opt => {
        const val = fc.valueTransform ? fc.valueTransform(opt) : opt;
        const text = fc.labelTransform ? fc.labelTransform(opt) : (typeof opt === 'string' ? opt.replace(/_/g, ' ') : opt);
        const isSelected = String(this.filters[fc.param] || '').toLowerCase() === String(val).toLowerCase();
        optionsHtml += `<option value="${escapeHtml(val)}" ${isSelected ? 'selected' : ''}>${escapeHtml(text)}</option>`;
      });

      select.innerHTML = optionsHtml;
      select.disabled = false;

      // Ensure select value reflects current filter
      if (this.filters[fc.param]) {
        select.value = this.filters[fc.param];
      }
    }
  }

  /**
   * Attach DOM event listeners for search input, select elements, and clear button.
   */
  attachEvents() {
    if (this.searchInput) {
      this.searchInput.addEventListener('input', (e) => {
        const val = e.target.value.trim();
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(() => {
          this.search = val;
          this.page = 1;
          this.triggerChange({ pushHistory: true });
        }, this.debounceMs);
      });

      this.searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          clearTimeout(this.debounceTimer);
          this.search = this.searchInput.value.trim();
          this.page = 1;
          this.triggerChange({ pushHistory: true });
        } else if (e.key === 'Escape') {
          e.preventDefault();
          clearTimeout(this.debounceTimer);
          this.searchInput.value = '';
          this.search = '';
          this.page = 1;
          this.triggerChange({ pushHistory: true });
        }
      });
    }

    // Attach immediate change listener to each select filter
    this.filterConfigs.forEach(fc => {
      const select = this.container.querySelector(`#filter-select-${fc.param}`);
      if (!select) return;

      select.addEventListener('change', (e) => {
        this.filters[fc.param] = e.target.value;
        this.page = 1;
        this.triggerChange({ pushHistory: true });
      });
    });

    if (this.btnClear) {
      this.btnClear.addEventListener('click', () => {
        this.clearAll();
      });
    }
  }

  /**
   * Handle browser navigation (back/forward).
   */
  handlePopState() {
    this.readStateFromUrl();

    if (this.searchInput) {
      this.searchInput.value = this.search;
    }

    this.filterConfigs.forEach(fc => {
      const select = this.container.querySelector(`#filter-select-${fc.param}`);
      if (select && !select.disabled) {
        select.value = this.filters[fc.param] || '';
      }
    });

    this.updateChipsAndClearButton();
    this.triggerChange({ pushHistory: false });
  }

  /**
   * Reset all filters to their defaults, clear search, and reset page to 1.
   */
  clearAll() {
    this.search = '';
    if (this.searchInput) {
      this.searchInput.value = '';
    }

    this.filterConfigs.forEach(fc => {
      this.filters[fc.param] = fc.default !== undefined ? fc.default : '';
      const select = this.container.querySelector(`#filter-select-${fc.param}`);
      if (select && !select.disabled) {
        select.value = this.filters[fc.param];
      }
    });

    this.page = 1;
    this.triggerChange({ pushHistory: true });
  }

  /**
   * Clear a single filter and re-trigger request.
   * @param {string} param
   */
  clearFilter(param) {
    if (param === 'search') {
      this.search = '';
      if (this.searchInput) {
        this.searchInput.value = '';
      }
    } else {
      const fc = this.filterConfigs.find(c => c.param === param);
      const defaultVal = fc && fc.default !== undefined ? fc.default : '';
      this.filters[param] = defaultVal;

      const select = this.container.querySelector(`#filter-select-${param}`);
      if (select && !select.disabled) {
        select.value = defaultVal;
      }
    }

    this.page = 1;
    this.triggerChange({ pushHistory: true });
  }

  /**
   * Check if any non-default filter is currently applied.
   * @returns {boolean}
   */
  hasActiveFilters() {
    if (this.search) return true;

    for (const fc of this.filterConfigs) {
      const current = this.filters[fc.param] || '';
      const def = fc.default || '';
      if (current !== def && current !== '') {
        return true;
      }
    }
    return false;
  }

  /**
   * Render removable active-filter chips and toggle Clear filters button visibility.
   */
  updateChipsAndClearButton() {
    if (!this.chipsRow || !this.btnClear) return;

    const chips = [];

    // Search chip
    if (this.search) {
      chips.push(`
        <div class="filter-chip" data-chip="search">
          <span>Search: "<strong>${escapeHtml(this.search)}</strong>"</span>
          <button type="button" class="filter-chip-remove" data-remove="search" aria-label="Remove search filter">✕</button>
        </div>
      `);
    }

    // Select filter chips
    this.filterConfigs.forEach(fc => {
      const val = this.filters[fc.param];
      const def = fc.default || '';
      if (val && val !== def && val !== 'all') {
        const select = this.container.querySelector(`#filter-select-${fc.param}`);
        const text = select && select.selectedOptions[0] ? select.selectedOptions[0].text : val;
        chips.push(`
          <div class="filter-chip" data-chip="${escapeHtml(fc.param)}">
            <span>${escapeHtml(fc.label)}: <strong>${escapeHtml(text)}</strong></span>
            <button type="button" class="filter-chip-remove" data-remove="${escapeHtml(fc.param)}" aria-label="Remove ${escapeHtml(fc.label)} filter">✕</button>
          </div>
        `);
      }
    });

    if (chips.length > 0) {
      this.chipsRow.innerHTML = chips.join('');
      this.btnClear.style.display = 'inline-flex';

      // Attach click events to chip remove buttons
      this.chipsRow.querySelectorAll('.filter-chip-remove').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const param = e.currentTarget.getAttribute('data-remove');
          if (param) {
            this.clearFilter(param);
          }
        });
      });
    } else {
      this.chipsRow.innerHTML = '';
      this.btnClear.style.display = 'none';
    }
  }

  /**
   * Sync filter state and page number to browser URL.
   */
  syncUrl() {
    const params = new URLSearchParams();

    // Preserve sort parameters if present in current URL
    const currentParams = new URLSearchParams(window.location.search);
    ['sort_by', 'sort_dir', 'sort'].forEach(k => {
      if (currentParams.has(k)) {
        params.set(k, currentParams.get(k));
      }
    });

    if (this.search) {
      params.set('search', this.search);
    }

    this.filterConfigs.forEach(fc => {
      const val = this.filters[fc.param];
      const def = fc.default || '';
      if (val && val !== def) {
        params.set(fc.param, val);
      }
    });

    if (this.page > 1) {
      params.set('page', String(this.page));
    }

    const query = params.toString();
    const newUrl = `${window.location.pathname}${query ? `?${query}` : ''}`;
    window.history.pushState(null, '', newUrl);
  }

  /**
   * Cancel in-flight request, update URL and chips, and invoke callback with new AbortController signal.
   * @param {Object} [options={ pushHistory: true }]
   */
  triggerChange({ pushHistory = true } = {}) {
    if (pushHistory) {
      this.syncUrl();
    }

    this.updateChipsAndClearButton();

    if (this.currentAbortController) {
      this.currentAbortController.abort();
    }
    this.currentAbortController = new AbortController();

    const filtersPayload = { ...this.filters };
    if (this.search) {
      filtersPayload.search = this.search;
    }

    try {
      this.onFilterChange({
        filters: filtersPayload,
        search: this.search,
        page: this.page,
        signal: this.currentAbortController.signal
      });
    } catch (err) {
      console.error('FilterBar onFilterChange error:', err);
    }
  }

  /**
   * Change current page and trigger data reload without resetting filters.
   * @param {number} newPage
   */
  setPage(newPage) {
    if (newPage === this.page) return;
    this.page = newPage;
    this.triggerChange({ pushHistory: true });
  }

  /**
   * Update the result count display.
   * @param {number} total
   */
  updateCount(total) {
    if (!this.resultCountEl) return;
    if (typeof total !== 'number' || isNaN(total)) {
      this.resultCountEl.textContent = '—';
      return;
    }

    const label = total === 1 ? this.noun.singular : this.noun.plural;
    this.resultCountEl.textContent = `${total.toLocaleString()} ${label}`;
  }

  /**
   * Render accessible empty-state message with Clear filters button.
   * @param {HTMLElement} targetContainer
   * @param {string} [customMessage='No results match these filters']
   */
  renderEmptyState(targetContainer, customMessage = 'No results match these filters') {
    if (!targetContainer) return;

    targetContainer.innerHTML = `
      <div class="filter-empty-state" role="status">
        <div class="filter-empty-icon" aria-hidden="true">🔍</div>
        <div class="filter-empty-text">${escapeHtml(customMessage)}</div>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-empty-clear-filters">
          Clear filters
        </button>
      </div>
    `;

    const btn = targetContainer.querySelector('#btn-empty-clear-filters');
    if (btn) {
      btn.addEventListener('click', () => {
        this.clearAll();
      });
    }
  }

  /**
   * Clean up event listeners and abort in-flight requests.
   */
  destroy() {
    window.removeEventListener('popstate', this.handlePopState);
    if (this.currentAbortController) {
      this.currentAbortController.abort();
    }
  }
}

/**
 * Factory helper function.
 * @param {Object} config
 * @returns {FilterBar}
 */
export function createFilterBar(config) {
  return new FilterBar(config);
}
