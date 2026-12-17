type ConfirmFn = (message: string, options?: { title?: string; confirmLabel?: string }) => Promise<boolean | undefined>;

const REPEAT_MESSAGE =
  'You started a credit purchase a few minutes ago. If that checkout is still open, finish it instead. Only continue if you want to pay again.';

/**
 * Start a Paystack credit top-up checkout.
 *
 * Asks the user before starting a second payment inside the repeat-purchase
 * window. Returns the checkout URL, or null when the user cancels.
 */
export async function startTopupCheckout(
  user: { id: string; email: string },
  credits: number,
  confirm: ConfirmFn,
): Promise<string | null> {
  const initialize = (confirmRepeat = false) =>
    fetch('/api/paystack/initialize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: user.id,
        credits,
        email: user.email,
        ...(confirmRepeat ? { confirm_repeat: true } : {}),
      }),
    });

  let response = await initialize();
  if (response.status === 409) {
    const err = await response.json().catch(() => ({}));
    if (err.code !== 'REPEAT_PURCHASE_CONFIRM') {
      throw new Error(err.error || 'Payment could not be initialized');
    }
    const ok = await confirm(REPEAT_MESSAGE, {
      title: 'Start another payment?',
      confirmLabel: 'Pay again',
    });
    if (!ok) return null;
    response = await initialize(true);
  }
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || 'Payment could not be initialized');
  }
  const data = await response.json();
  return data.authorization_url || null;
}
