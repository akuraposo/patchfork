export interface VerifyOptions {
  payload: string;
  signature: string;
  secret: string;
  timestampMs?: number;
  maxAgeMs?: number;
}

export declare function computeSignature(payload: string, secret: string): string;
export declare function verifySignatureStrict(options: VerifyOptions): boolean;
