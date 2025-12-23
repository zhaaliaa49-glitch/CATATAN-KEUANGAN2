
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

export interface Transaction {
  id: string;
  customerName: string;
  productType: string; // "1500", "2000", or custom name
  price: number;
  quantity: number;
  total: number;
  setoran: number; // Deposit amount if any
  type: 'sale' | 'deposit';
  timestamp: number;
  day: string; // e.g., "Senin"
  signed: boolean;
  setoranStatus: 'sudah' | 'belum';
}

export interface Artifact {
  id: string;
  styleName: string;
  html: string;
  status: 'streaming' | 'complete' | 'error';
}

export interface Session {
    id: string;
    prompt: string;
    timestamp: number;
    artifacts: Artifact[];
}
