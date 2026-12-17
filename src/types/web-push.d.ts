// Tipos da parte da biblioteca web-push (v4, módulo ES) que o app usa.
declare module "web-push" {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type VapidDetails = { subject: string; publicKey: string; privateKey: string };
  export type RequestOptions = {
    vapidDetails?: VapidDetails;
    TTL?: number;
    urgency?: "very-low" | "low" | "normal" | "high";
    topic?: string;
    timeout?: number;
  };
  export type SendResult = { statusCode: number; body: string; headers: Record<string, string | string[] | undefined> };
  export function sendNotification(subscription: PushSubscription, payload?: string | null, options?: RequestOptions): Promise<SendResult>;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
  export class WebPushError extends Error {
    statusCode: number;
    body: string;
    endpoint: string;
  }
}
