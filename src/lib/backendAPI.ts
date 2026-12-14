/**
 * Backend API Client
 * Handles communication with Vercel serverless functions
 */

const API_BASE = import.meta.env.VITE_API_URL || '';

export interface CreditDeductRequest {
  user_id: string;
  amount: number;
  reason: string;
  metadata?: any;
  /** 'agency' spends the shared agency pool instead of personal credits */
  pool?: 'personal' | 'agency';
}

export interface CreditRefundRequest {
  user_id: string;
  /** Which charge this reverses — the SERVER decides the amount (never the client) */
  scope: 'render' | 'avatar' | 'edit' | 'description' | 'social_post' | 'social_pack' | 'script' | 'rerender' | 'translate';
}

export interface CreditTransferRequest {
  from_user_id: string;
  to_user_id: string;
  amount: number;
  reason?: string;
}

export interface CreditReportResponse {
  success: boolean;
  period: string;
  start_date: string;
  end_date: string;
  current_balance: number;
  total_credits_used: number;
  total_credits_purchased: number;
  credits_by_feature: {
    videoGeneration: number;
    imageEditing: number;
    flashHead: number;
    other: number;
  };
  daily_usage: Array<{
    date: string;
    used: number;
    purchased: number;
  }>;
  average_cost_per_video: number;
  estimated_roi: number;
  transaction_count: number;
}

export interface PaymentInitializeResponse {
  success: boolean;
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaymentVerifyResponse {
  success: boolean;
  credits_added: number;
  new_balance: number;
  reference: string;
}

export const BackendAPI = {
  /**
   * Deduct credits from user account
   */
  async deductCredits(params: CreditDeductRequest) {
    const response = await fetch(`${API_BASE}/api/credits?action=deduct`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const error = await response.json();
      const err: any = new Error(error.error || 'Failed to deduct credits');
      // Machine-readable branch key (lib/apiError.ts) + HTTP status, so
      // callers can map INSUFFICIENT_CREDITS/402 to the low-credit flow
      // instead of a generic error.
      err.code = error.code;
      err.status = response.status;
      throw err;
    }

    return response.json();
  },

  /**
   * What the NEXT Translate costs this account right now — the normal price,
   * or free while the trial's free-translate allowance lasts. The mismatch
   * banner reads this before the click so the cost is visible up front.
   */
  async translateQuote(userId: string) {
    const response = await fetch(
      `${API_BASE}/api/credits?action=translate_quote&user_id=${encodeURIComponent(userId)}`
    );

    if (!response.ok) {
      throw new Error('Failed to load the translate price');
    }

    return response.json();
  },

  /**
   * Request a refund for a failed/cancelled charge.
   *
   * The client sends only WHICH charge (scope) — the API reverses exactly
   * one matching, not-yet-reversed deduction for its own amount. This
   * replaced the old `action=add {source:'refund'}` call, which let any
   * signed-in user mint arbitrary credits (self-refund hole).
   */
  async refundCredits(params: CreditRefundRequest) {
    const response = await fetch(`${API_BASE}/api/credits?action=refund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to refund credits');
    }

    return response.json();
  },

  /**
   * Transfer credits between users
   */
  async transferCredits(params: CreditTransferRequest) {
    const response = await fetch(`${API_BASE}/api/credits?action=transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to transfer credits');
    }

    return response.json();
  },

  /**
   * Get credit usage report
   */
  async getCreditReport(userId: string, period: string = '30d'): Promise<CreditReportResponse> {
    const response = await fetch(`${API_BASE}/api/credits?action=report&user_id=${userId}&period=${period}`);

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to get credit report');
    }

    return response.json();
  },

  /**
   * Initialize Paystack payment
   */
  async initializePayment(userId: string, credits: number, email: string): Promise<PaymentInitializeResponse> {
    const response = await fetch(`${API_BASE}/api/paystack/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, credits, email }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to initialize payment');
    }

    return response.json();
  },

  /**
   * Buy a 12-month credit bundle. The server owns the price and the credit
   * count (lib/bundles.ts) — the browser only names the bundle, so a modified
   * client can never choose what it pays or what it receives.
   */
  async initializeBundlePayment(userId: string, bundleId: string, email: string): Promise<PaymentInitializeResponse> {
    const response = await fetch(`${API_BASE}/api/paystack/initialize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, bundle_id: bundleId, email, confirm_repeat: true }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to initialize payment');
    }

    return response.json();
  },

  /**
   * Verify Paystack payment
   */
  async verifyPayment(reference: string): Promise<PaymentVerifyResponse> {
    const response = await fetch(`${API_BASE}/api/paystack/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reference }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to verify payment');
    }

    return response.json();
  },

  /**
   * Plan checkout was removed on 2026-12-14 with the plan ladder: new plan
   * sales are closed and /api/subscriptions?action=checkout answers 410
   * PLANS_RETIRED. Bundles are bought through initializeBundlePayment above;
   * existing subscribers renew through Paystack, not through the browser.
   */

  /**
   * Cancel subscription
   */
  async cancelSubscription(userId: string, immediate: boolean = false) {
    const response = await fetch(`${API_BASE}/api/subscriptions?action=cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, immediate }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || 'Failed to cancel subscription');
    }

    return response.json();
  },
};

export default BackendAPI;
