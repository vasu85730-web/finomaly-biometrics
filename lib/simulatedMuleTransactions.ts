/**
 * lib/simulatedMuleTransactions.ts
 *
 * High-fidelity simulated banking transaction history for sessions flagged as Anomaly / Mule Detected.
 * Demonstrates how Finomaly's real-time behavioral biometric engine safeguards banking rails,
 * UPI gateways, and IMPS rails from mule account takeovers, rapid fund layering, and cashouts.
 */

export interface MuleTransaction {
  id: string;
  timestampOffset: string; // e.g. "+00:24s"
  timestampFull: string;
  type: 'INFLOW_CREDIT' | 'OUTFLOW_UPI' | 'OUTFLOW_CRYPTO' | 'OUTFLOW_IMPS' | 'CASHOUT_ATM';
  typeLabel: string;
  counterparty: string;
  counterpartyBank: string;
  amount: number;
  currency: string;
  direction: 'CR' | 'DR';
  status: 'BLOCKED' | 'HELD_ESCROW' | 'GATEWAY_REJECTED' | 'CREDITED';
  statusLabel: string;
  finomalyAction: string;
  riskFlags: string[];
}

export interface MuleSessionForensics {
  sessionId: string;
  accountNumber: string;
  accountHolder: string;
  riskLevel: 'CRITICAL_MULE_BURST' | 'SUSPECTED_TAKEOVER' | 'HIGH_VELOCITY_SIPHON';
  riskScore: number; // 0 - 100
  totalInflow: number;
  totalOutflowAttempted: number;
  totalFundsBlockedOrHeld: number;
  burstDurationSeconds: number;
  muleRingConsortiumMatch: boolean;
  transactions: MuleTransaction[];
  mitigationsExecuted: string[];
}

// Deterministic or randomized realistic mule scenario generator
export function getSimulatedMuleForensics(sessionId: string, baseTime?: string): MuleSessionForensics {
  const baseDate = baseTime ? new Date(baseTime) : new Date();
  const formatOffset = (seconds: number) => {
    const d = new Date(baseDate.getTime() + seconds * 1000);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  // Pre-configured realistic transaction patterns matching Indian banking fraud cases (I4C / RBI Mule patterns)
  const isAgent = sessionId.toLowerCase().includes('agent') || sessionId.toLowerCase().includes('bot');
  
  const inflowAmount = 50000;
  const outflow1 = 24500;
  const outflow2 = 18000;
  const outflow3 = 7000;

  const transactions: MuleTransaction[] = [
    {
      id: `TXN_${Math.floor(100000 + Math.random() * 900000)}_IMPS`,
      timestampOffset: '-01:45s (Pre-login)',
      timestampFull: formatOffset(-105),
      type: 'INFLOW_CREDIT',
      typeLabel: 'IMPS Inward Credit (Victim Transfer)',
      counterparty: 'sharma.vikram.ext@hdfcbank',
      counterpartyBank: 'HDFC Bank Ltd',
      amount: inflowAmount,
      currency: 'INR',
      direction: 'CR',
      status: 'CREDITED',
      statusLabel: 'Completed (Initial Lure Deposit)',
      finomalyAction: 'Account marked as Dormant-to-Hyperactive monitor trigger',
      riskFlags: [
        'Sudden lump-sum credit after 42 days of account dormancy',
        'Source account reported in external cybercrime complaint pool',
      ],
    },
    {
      id: `TXN_${Math.floor(100000 + Math.random() * 900000)}_UPI`,
      timestampOffset: '+00:32s post-login',
      timestampFull: formatOffset(32),
      type: 'OUTFLOW_UPI',
      typeLabel: 'UPI Dispersal to P2P Wallet (Layer 1)',
      counterparty: 'mule.node.784@paytm',
      counterpartyBank: 'Paytm Payments Bank',
      amount: outflow1,
      currency: 'INR',
      direction: 'DR',
      status: 'BLOCKED',
      statusLabel: 'Blocked in Real-Time by Finomaly',
      finomalyAction: 'Biometric Neuromuscular Mismatch (Score < 20%) auto-triggered Payment Intercept',
      riskFlags: [
        'Dispersal attempt 32s after anomalous login',
        'Beneficiary VPA created < 48 hours ago',
        'Keystroke hold-time variance collapsed to sub-human robotic interval',
      ],
    },
    {
      id: `TXN_${Math.floor(100000 + Math.random() * 900000)}_CRYPTO`,
      timestampOffset: '+01:14s post-login',
      timestampFull: formatOffset(74),
      type: 'OUTFLOW_CRYPTO',
      typeLabel: 'IMPS to Crypto Merchant P2P Node',
      counterparty: 'binance.p2p.escrow92@icici',
      counterpartyBank: 'ICICI Bank Ltd',
      amount: outflow2,
      currency: 'INR',
      direction: 'DR',
      status: 'HELD_ESCROW',
      statusLabel: 'Quarantined & Held in 12h Escrow',
      finomalyAction: 'Autonomous Banking Circuit-Breaker held transaction pending FIDO2 hardware challenge',
      riskFlags: [
        'High-velocity structuring (< ₹25,000 threshold avoidance)',
        'Mule consortium registry match for recipient merchant IFSC',
      ],
    },
    {
      id: `TXN_${Math.floor(100000 + Math.random() * 900000)}_ATM`,
      timestampOffset: '+02:08s post-login',
      timestampFull: formatOffset(128),
      type: 'CASHOUT_ATM',
      typeLabel: 'Cardless Cashout Attempt (ATM Rail)',
      counterparty: 'ATM-NCR-SOUTH-DEL-04',
      counterpartyBank: 'State Bank of India',
      amount: outflow3,
      currency: 'INR',
      direction: 'DR',
      status: 'GATEWAY_REJECTED',
      statusLabel: 'Hard Gateway Rejection',
      finomalyAction: 'All ATM cardless cashout tokens revoked across inter-bank NPCI switch',
      riskFlags: [
        'Geo-velocity impossibility: typing IP location does not match ATM terminal GPS',
        'Exhaustive balance wipe pattern (Attempting 100% account drainage)',
      ],
    },
  ];

  return {
    sessionId,
    accountNumber: '•••• •••• 4910',
    accountHolder: 'Pooja Verma (Targeted Account)',
    riskLevel: isAgent ? 'CRITICAL_MULE_BURST' : 'HIGH_VELOCITY_SIPHON',
    riskScore: isAgent ? 99 : 94,
    totalInflow: inflowAmount,
    totalOutflowAttempted: outflow1 + outflow2 + outflow3,
    totalFundsBlockedOrHeld: outflow1 + outflow2 + outflow3,
    burstDurationSeconds: 128,
    muleRingConsortiumMatch: true,
    transactions,
    mitigationsExecuted: [
      'Real-time UPI Autopay & Outbound Transfer Rail paused',
      'Dispatched 12-hour cooling-off quarantine to linked NPCI switches',
      'Automated Suspicious Activity Report (SAR / Form I4C-Cyber) staged for compliance dispatch',
      'Biometric re-enrollment required before any beneficiary addition',
    ],
  };
}
