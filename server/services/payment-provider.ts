/**
 * The seam where a licensed payment provider plugs in.
 *
 * Collection, refunds and retailer settlement are separate concerns: this interface covers the first two,
 * settlement lives in services/ledger.ts and is recorded by an administrator. Nothing outside this file knows
 * which provider is in use. To go live, implement PaymentProvider for your provider, return it from
 * server/node/main.ts, and point its webhook at POST /api/webhooks/payments/:provider.
 */
import { hmac, safeEqual } from '../core/crypto';
import { rid } from '../core/env';
export interface ChargeRequest {
  reference: string;
  amount: number;
  currency: 'RWF';
  method: string;
  phone?: string;
  description: string;
}
/** `reference` is our own id for the payment or refund. Send it whenever the provider echoes it: it still finds the payment if the reply to createCharge never reached us. */
export interface PaymentEvent {
  eventId: string;
  providerRef: string;
  reference?: string;
  type: 'succeeded' | 'failed' | 'refund_succeeded' | 'refund_failed';
  reason?: string;
  /** What was actually collected. Send it whenever the provider reports it: a mismatch is refused. */ amount?: number;
}
/** Throw this from createCharge only when the provider definitely refused. Any other error is treated as "we don't know". */
export class ChargeRefused extends Error {}
export interface PaymentProvider {
  id: string;
  /** True when no real money can move. The interface labels itself from this flag. */
  test: boolean;
  /** Start a charge. `next` is where the payer goes; omit it when the prompt appears on their phone. */
  createCharge(r: ChargeRequest): Promise<{ providerRef: string; next?: string }>;
  /** Verify the signature, in whichever header this provider uses, and parse. Must throw on anything not provably from the provider. */
  parseWebhook(rawBody: string, header: (name: string) => string | undefined): Promise<PaymentEvent>;
  refund(r: {
    providerRef: string;
    amount: number;
    reference: string;
  }): Promise<{ status: 'succeeded' | 'processing' | 'failed' }>;
}
/** Test environment. Money never moves; a person chooses the outcome on a screen that says so. */
export class SandboxProvider implements PaymentProvider {
  id = 'sandbox';
  test = true;
  constructor(private secret: string) {}
  async createCharge() {
    const providerRef = `test_${rid(18)}`;
    return { providerRef, next: `/sandbox/${providerRef}` };
  }
  async parseWebhook(raw: string, header: (name: string) => string | undefined) {
    if (!safeEqual(await hmac(this.secret, raw), header('x-signature') ?? ''))
      throw new Error('Bad signature');
    return JSON.parse(raw) as PaymentEvent;
  }
  async refund() {
    return { status: 'succeeded' as const };
  }
  /** Produces what a real provider would POST to the webhook, signed the same way. */
  async simulate(providerRef: string, outcome: 'approve' | 'decline') {
    const e: PaymentEvent = {
      eventId: `evt_${rid(18)}`,
      providerRef,
      type: outcome === 'approve' ? 'succeeded' : 'failed',
      reason: outcome === 'decline' ? 'Declined by payer' : undefined,
    };
    const body = JSON.stringify(e);
    return { body, signature: await hmac(this.secret, body) };
  }
}
