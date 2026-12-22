/**
 * @file dialog.js
 * @description Accessible Dialog and Confirm Dialog Components using Native HTML5 <dialog>.
 * Enforces sticky header/footer, scrollable body, keyboard focus trap, Esc dismissal, and focus return.
 */

import { el } from '../utils/dom.js';
import { mountWorkspace } from './workspace-panel.js';

/**
 * Scroll the first invalid field inside a form/container into view and focus it.
 * @param {HTMLElement} container
 * @param {HTMLElement} [targetField=null]
 */
export function scrollFirstInvalidIntoView(container, targetField = null) {
  const field = targetField || container?.querySelector('.is-invalid, [aria-invalid="true"], :invalid');
  if (field && typeof field.scrollIntoView === 'function') {
    field.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (typeof field.focus === 'function') {
      field.focus();
    }
  }
}

/**
 * Create and show a native accessible modal dialog.
 * @param {Object} options
 * @param {string} options.title
 * @param {HTMLElement|string} [options.content]
 * @param {string} [options.message] - Alias for content
 * @param {string} [options.confirmText='Confirm']
 * @param {string} [options.cancelText='Cancel']
 * @param {boolean} [options.isDanger=false]
 * @param {boolean} [options.hideFooter=false]
 * @param {Function} [options.onConfirm]
 * @param {Function} [options.onCancel]
 * @param {HTMLElement} [options.triggerEl=null]
 * @returns {HTMLDialogElement}
 */
export function createDialog({
  title,
  content,
  message = '',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = false,
  hideFooter = false,
  onConfirm = null,
  onCancel = null,
  triggerEl = null,
  presentation = "modal"
}) {
  const activeTrigger = triggerEl || document.activeElement;
  const uid = `dialog-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

  const isPage=presentation==='page';
  let restore,dirty=false,busy=false;
  const dialog = el(isPage?'section':'dialog', {
    className: isPage?'record-workspace dialog-workspace':'modal',
    attrs: {'aria-labelledby': `${uid}-title`, ...(isPage?{}:{'aria-modal':'true'})}
  });
  function close(){if(isPage)restore();else dialog.close();}
  async function cancel(){
    if(busy)return;
    if(isPage&&dirty&&!await confirmDialog({title:'Discard changes?',content:'Unsaved changes will be lost.',confirmText:'Discard',isDanger:true}))return;
    close();onCancel?.();
  }
  dialog.addEventListener('input',()=>{dirty=true;});

  const header = el('div', {
    className: 'modal-header',
    children: [
      el(isPage?'h1':'h3', { className: 'modal-title', attrs: { id: `${uid}-title` }, text: title }),
      el('button', {
        className: isPage?'btn btn-secondary workspace-back':'modal-close-btn',
        text: isPage?'‹ Back to list':'✕',
        attrs: { type: 'button', 'aria-label': 'Close dialog' },
        on: {
          click: () => {
            cancel();
          }
        }
      })
    ]
  });

  const bodyContent = content !== undefined && content !== null ? content : message;
  const body = el('div', { className: 'modal-body', attrs: { tabindex: '0' } });
  if (bodyContent instanceof Node) {
    body.appendChild(bodyContent);
  } else if (typeof bodyContent === 'string') {
    body.textContent = bodyContent;
  }

  dialog.appendChild(header);
  dialog.appendChild(body);

  if (!hideFooter) {
    const footer = el('div', { className: 'modal-footer' });

    const cancelBtn = el('button', {
      className: 'btn btn-secondary',
      text: cancelText,
      attrs: { type: 'button' },
      on: {
        click: () => {
          cancel();
        }
      }
    });

    const confirmBtn = el('button', {
      className: `btn ${isDanger ? 'btn-danger' : 'btn-primary'}`,
      text: confirmText,
      attrs: { type: 'button' },
      on: {
        click: async () => {
          if (confirmBtn.disabled) return;
          if (onConfirm) {
            busy=true;
            confirmBtn.disabled = true;
            confirmBtn.classList.add('is-loading');
            try {
              const res = await onConfirm();
              if (res !== false) {
                dirty=false;close();
              } else {
                scrollFirstInvalidIntoView(body);
              }
            } finally {
              busy=false;
              if (document.body.contains(confirmBtn)) {
                confirmBtn.disabled = false;
                confirmBtn.classList.remove('is-loading');
              }
            }
          } else {
            close();
          }
        }
      }
    });

    footer.appendChild(cancelBtn);
    footer.appendChild(confirmBtn);
    dialog.appendChild(footer);
  }

  if(isPage){restore=mountWorkspace(dialog,{triggerEl:activeTrigger,dirty:()=>dirty});return dialog;}
  dialog.addEventListener('cancel', (event) => {
    if(busy){event.preventDefault();return;}
    if (onCancel) onCancel();
  });

  // Remove dialog from DOM on close & restore focus
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!document.querySelector('dialog[open]')) {
      document.body.classList.remove('modal-open');
    }
    if (activeTrigger && typeof activeTrigger.focus === 'function' && document.body.contains(activeTrigger)) {
      activeTrigger.focus();
    }
  });

  document.body.appendChild(dialog);
  document.body.classList.add('modal-open');
  dialog.showModal();
  return dialog;
}

/**
 * Convenient confirm dialog wrapper.
 * @param {Object} options
 * @returns {Promise<boolean>}
 */
export function confirmDialog(options) {
  return new Promise((resolve) => {
    createDialog({
      ...options,
      onConfirm: () => {
        resolve(true);
        return true;
      },
      onCancel: () => {
        resolve(false);
      }
    });
  });
}
