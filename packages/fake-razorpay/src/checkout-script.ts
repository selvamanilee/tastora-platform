/** Stands in for checkout.js: the same `window.Razorpay`, with buttons in place of a bank. */
export const checkoutScript = (baseUrl: string): string => `
window.Razorpay = class {
  constructor(options) {
    this.options = options;
    this.listeners = {};
  }
  on(event, listener) {
    this.listeners[event] = listener;
  }
  open() {
    const { options, listeners } = this;
    const dialog = document.createElement('dialog');
    dialog.setAttribute('aria-label', 'Pretend payment');
    dialog.style.cssText = 'margin:auto;padding:24px;border:2px solid #000;max-width:20rem;font:16px sans-serif';
    const text = document.createElement('p');
    text.textContent = 'Pretend payment of ₹' + options.amount / 100 + '. No money moves.';
    dialog.append(text);
    const button = (label, act) => {
      const element = document.createElement('button');
      element.textContent = label;
      element.style.cssText = 'display:block;width:100%;min-height:44px;margin-top:12px;border:1px solid #000';
      element.onclick = act;
      dialog.append(element);
    };
    const pay = async (outcome) => {
      const response = await fetch(${JSON.stringify(baseUrl)} + '/fake/pay', {
        method: 'POST',
        body: JSON.stringify({ orderId: options.order_id, outcome }),
      });
      return response.json();
    };
    const close = () => { dialog.close(); dialog.remove(); };
    button('Pay', async () => { const result = await pay('captured'); close(); options.handler(result); });
    button('Fail', async () => {
      const { error } = await pay('failed');
      text.textContent = error.description;
      listeners['payment.failed']?.({ error });
    });
    button('Close', () => { close(); options.modal?.ondismiss?.(); });
    dialog.oncancel = (event) => { event.preventDefault(); close(); options.modal?.ondismiss?.(); };
    document.body.append(dialog);
    dialog.showModal();
  }
};
`;
