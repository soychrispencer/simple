import { fetchExternal } from '../../../lib/fetch-external.js';
import { FANS_CURRENCY_META, type FansContentLane, type FansCurrencyCode } from '../pricing.js';

export type UsdcNetworkId = 'base' | 'polygon' | 'arbitrum' | 'optimism' | 'solana';

export type UsdcNetworkConfig = {
    id: UsdcNetworkId;
    label: string;
    chainId: number | null;
    rpcUrl: string;
    usdcContracts: string[];
    explorerTxPrefix: string;
    decimals: 6;
};

export const USDC_NETWORKS: Record<UsdcNetworkId, UsdcNetworkConfig> = {
    base: {
        id: 'base',
        label: 'Base (Recomendada · < $0.01)',
        chainId: 8453,
        rpcUrl: process.env.FANS_RPC_BASE?.trim() || 'https://mainnet.base.org',
        usdcContracts: ['0x833589fcd6edb6e08f4c7c32d4f71b54bda02913'],
        explorerTxPrefix: 'https://basescan.org/tx/',
        decimals: 6,
    },
    polygon: {
        id: 'polygon',
        label: 'Polygon (PoS · < $0.01)',
        chainId: 137,
        rpcUrl: process.env.FANS_RPC_POLYGON?.trim() || 'https://polygon-rpc.com',
        usdcContracts: [
            '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
            '0x2791bca1f2de4661ed88a30c99a7a9449aa84174',
        ],
        explorerTxPrefix: 'https://polygonscan.com/tx/',
        decimals: 6,
    },
    arbitrum: {
        id: 'arbitrum',
        label: 'Arbitrum One',
        chainId: 42161,
        rpcUrl: process.env.FANS_RPC_ARBITRUM?.trim() || 'https://arb1.arbitrum.io/rpc',
        usdcContracts: ['0xaf88d065e77c8cc2239327c5edb3a432268e5831'],
        explorerTxPrefix: 'https://arbiscan.io/tx/',
        decimals: 6,
    },
    optimism: {
        id: 'optimism',
        label: 'Optimism',
        chainId: 10,
        rpcUrl: process.env.FANS_RPC_OPTIMISM?.trim() || 'https://mainnet.optimism.io',
        usdcContracts: ['0x0b2c639c533813f4aa9d7837caf62653d097ff85'],
        explorerTxPrefix: 'https://optimistic.etherscan.io/tx/',
        decimals: 6,
    },
    solana: {
        id: 'solana',
        label: 'Solana (SPL USDC)',
        chainId: null,
        rpcUrl: process.env.FANS_RPC_SOLANA?.trim() || 'https://api.mainnet-beta.solana.com',
        usdcContracts: ['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
        explorerTxPrefix: 'https://solscan.io/tx/',
        decimals: 6,
    },
};

export type DirectPaymentOption = {
    id: 'mercadopago' | 'usdc_direct' | 'bank_transfer' | 'payment_link';
    label: string;
    description: string;
    available: boolean;
    unavailableReason?: string;
    /** Costo del medio de pago, informado con transparencia (SimpleFans no cobra comisión). */
    feeLabel?: string;
    /** automatic: se confirma solo · manual: el creador confirma con el comprobante. */
    confirmation?: 'automatic' | 'manual';
    network?: UsdcNetworkId;
    networkLabel?: string;
    walletAddress?: string;
};

export function normalizeUsdcNetwork(raw: string | null | undefined): UsdcNetworkId {
    if (raw === 'polygon' || raw === 'arbitrum' || raw === 'optimism' || raw === 'solana') return raw;
    return 'base';
}

export function isValidUsdcWalletAddress(address: string, network: UsdcNetworkId): boolean {
    const trimmed = address.trim();
    if (network === 'solana') {
        return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
    }
    return /^0x[a-fA-F0-9]{40}$/.test(trimmed);
}

export function isValidTxHash(txHash: string, network: UsdcNetworkId): boolean {
    const trimmed = txHash.trim();
    if (network === 'solana') {
        return /^[1-9A-HJ-NP-Za-km-z]{64,96}$/.test(trimmed);
    }
    return /^0x[a-fA-F0-9]{64}$/.test(trimmed);
}

export function convertAmountToUsd(amount: number, currency: FansCurrencyCode): number {
    if (currency === 'USD') {
        return Math.max(0.5, Math.round(amount * 100) / 100);
    }
    const rate = FANS_CURRENCY_META[currency]?.usdRateApprox || 950;
    const rawUsd = amount / rate;
    return Math.max(0.5, Math.round(rawUsd * 100) / 100);
}

export function buildCreatorPaymentOptions(creator: {
    mpAccessToken?: string | null;
    usdcWalletAddress?: string | null;
    usdcNetwork?: string | null;
    contentLane?: string | null;
    acceptsTransfer?: boolean | null;
    bankTransferData?: unknown;
    acceptsPaymentLink?: boolean | null;
    paymentLinkUrl?: string | null;
}): DirectPaymentOption[] {
    const net = normalizeUsdcNetwork(creator.usdcNetwork);
    const netCfg = USDC_NETWORKS[net];
    const isAdult = (creator.contentLane as FansContentLane) === 'adult_verified';
    const mpConnected = Boolean(creator.mpAccessToken);
    const usdcConnected = Boolean(creator.usdcWalletAddress);
    const transferReady = Boolean(creator.acceptsTransfer && creator.bankTransferData);
    const linkReady = Boolean(creator.acceptsPaymentLink && creator.paymentLinkUrl);

    // Los datos bancarios y el link no se exponen aquí: solo se entregan al fan al iniciar su pago.
    return [
        {
            id: 'mercadopago',
            label: 'Mercado Pago',
            description: 'Tarjeta, débito o cuenta Mercado Pago directo al creador.',
            available: mpConnected && !isAdult,
            unavailableReason: isAdult
                ? 'Mercado Pago no permite cobros para contenido +18.'
                : !mpConnected
                    ? 'El creador aún no conectó su cuenta de Mercado Pago.'
                    : undefined,
            feeLabel: 'Comisión de Mercado Pago según la cuenta del creador',
            confirmation: 'automatic',
        },
        {
            id: 'bank_transfer',
            label: 'Transferencia bancaria',
            description: 'Transfiere directo a la cuenta del creador y sube tu comprobante.',
            available: transferReady,
            unavailableReason: transferReady ? undefined : 'El creador no recibe transferencias.',
            feeLabel: 'Sin comisión',
            confirmation: 'manual',
        },
        {
            id: 'payment_link',
            label: 'Link de pago',
            description: 'Paga con el link del creador y sube tu comprobante.',
            available: linkReady,
            unavailableReason: linkReady ? undefined : 'El creador no tiene link de pago.',
            feeLabel: 'Según el proveedor del creador',
            confirmation: 'manual',
        },
        {
            id: 'usdc_direct',
            label: 'Dólar Digital (USDC)',
            description: `Transferencia directa sin fronteras por ${netCfg.label}.`,
            available: usdcConnected,
            network: net,
            networkLabel: netCfg.label,
            walletAddress: creator.usdcWalletAddress ?? undefined,
            unavailableReason: !usdcConnected
                ? 'El creador aún no configuró su billetera USDC.'
                : undefined,
            feeLabel: 'Solo el costo de red (centavos)',
            confirmation: 'automatic',
        },
    ];
}

const ERC20_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

export type EvmLogEntry = {
    address?: string;
    topics?: string[];
    data?: string;
};

/**
 * Pure parser checking ERC-20 Transfer(from, to, value) logs against official USDC contracts
 * and expected creator recipient wallet (6-decimal USDC raw units).
 */
export function verifyEvmUsdcReceiptLogs(input: {
    logs: EvmLogEntry[];
    usdcContracts: string[];
    recipientAddress: string;
    minRawAmount: bigint;
}): { matched: boolean; paidRawAmount: bigint } {
    const allowedContracts = new Set(input.usdcContracts.map((c) => c.toLowerCase()));
    const targetAddr = input.recipientAddress.trim().toLowerCase().replace(/^0x/, '');

    let totalToRecipient = 0n;
    for (const log of input.logs) {
        const contractAddr = (log.address ?? '').toLowerCase();
        if (!allowedContracts.has(contractAddr)) continue;
        const topics = log.topics ?? [];
        if (topics.length < 3) continue;
        if (topics[0]?.toLowerCase() !== ERC20_TRANSFER_TOPIC) continue;
        const topicTo = (topics[2] ?? '').toLowerCase().replace(/^0x/, '').slice(-40);
        if (topicTo !== targetAddr) continue;
        try {
            const val = BigInt(log.data ?? '0x0');
            if (val > 0n) totalToRecipient += val;
        } catch {
            // Skip malformed log value
        }
    }

    return {
        matched: totalToRecipient >= input.minRawAmount && totalToRecipient > 0n,
        paidRawAmount: totalToRecipient,
    };
}

/**
 * Pure verifier checking Solana getTransaction token balance deltas for official SPL USDC mint.
 */
export function verifySolanaUsdcBalanceDelta(input: {
    txResult: {
        meta?: {
            err?: unknown;
            preTokenBalances?: Array<{ owner?: string; mint?: string; uiTokenAmount?: { amount?: string } }>;
            postTokenBalances?: Array<{ owner?: string; mint?: string; uiTokenAmount?: { amount?: string } }>;
        } | null;
    } | null;
    usdcMint: string;
    recipientAddress: string;
    minRawAmount: bigint;
}): { matched: boolean; paidRawAmount: bigint } {
    const meta = input.txResult?.meta;
    if (!meta || meta.err != null) {
        return { matched: false, paidRawAmount: 0n };
    }
    const targetOwner = input.recipientAddress.trim();
    const sumForOwner = (rows: typeof meta.preTokenBalances) => {
        let total = 0n;
        for (const r of rows ?? []) {
            if (r.mint === input.usdcMint && r.owner === targetOwner && r.uiTokenAmount?.amount) {
                try {
                    total += BigInt(r.uiTokenAmount.amount);
                } catch {
                    // Ignore parse error
                }
            }
        }
        return total;
    };

    const before = sumForOwner(meta.preTokenBalances);
    const after = sumForOwner(meta.postTokenBalances);
    const delta = after - before;
    return {
        matched: delta >= input.minRawAmount && delta > 0n,
        paidRawAmount: delta > 0n ? delta : 0n,
    };
}

/**
 * Verifies a real on-chain USDC transaction directly via public mainnet RPC.
 * Never fakes approval: unconfirmed, mismatched recipient, wrong token, or insufficient value fail explicitly.
 */
export async function verifyUsdcTransferOnChain(input: {
    network: UsdcNetworkId;
    txHash: string;
    recipientAddress: string;
    expectedUsd: number;
}): Promise<{ ok: true; txHash: string; paidUsd: number } | { ok: false; error: string }> {
    const txHash = input.txHash.trim();
    if (!isValidTxHash(txHash, input.network)) {
        return {
            ok: false,
            error: input.network === 'solana'
                ? 'La firma de transacción Solana no tiene un formato válido.'
                : 'El hash de transacción debe comenzar con 0x y tener 66 caracteres.',
        };
    }

    const cfg = USDC_NETWORKS[input.network];
    // Allow 2% tolerance for minor currency rounding between quote and on-chain transfer
    const minRawAmount = BigInt(Math.max(100_000, Math.floor(input.expectedUsd * 1_000_000 * 0.98)));

    try {
        if (input.network === 'solana') {
            const res = await fetchExternal(cfg.rpcUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'getTransaction',
                    params: [txHash, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 }],
                }),
            });
            if (!res.ok) {
                return { ok: false, error: `No pudimos consultar la red ${cfg.label} (HTTP ${res.status}).` };
            }
            const json = await res.json() as { result?: any; error?: { message?: string } };
            if (json.error || !json.result) {
                return { ok: false, error: 'Transacción aún no confirmada o no encontrada en Solana.' };
            }
            const check = verifySolanaUsdcBalanceDelta({
                txResult: json.result,
                usdcMint: cfg.usdcContracts[0],
                recipientAddress: input.recipientAddress,
                minRawAmount,
            });
            if (!check.matched) {
                return {
                    ok: false,
                    error: 'La transacción no acreditó suficiente USDC a la billetera destino en Solana.',
                };
            }
            return {
                ok: true,
                txHash,
                paidUsd: Number(check.paidRawAmount) / 1_000_000,
            };
        }

        const res = await fetchExternal(cfg.rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 1,
                method: 'eth_getTransactionReceipt',
                params: [txHash],
            }),
        });
        if (!res.ok) {
            return { ok: false, error: `No pudimos consultar la red ${cfg.label} (HTTP ${res.status}).` };
        }
        const json = await res.json() as { result?: { status?: string; logs?: EvmLogEntry[] } | null };
        const receipt = json.result;
        if (!receipt) {
            return { ok: false, error: `Transacción aún pendiente o no encontrada en ${cfg.label}. Espera unos segundos e inténtalo de nuevo.` };
        }
        if (receipt.status !== '0x1') {
            return { ok: false, error: 'La transacción falló en blockchain (status revertido).' };
        }
        const check = verifyEvmUsdcReceiptLogs({
            logs: receipt.logs ?? [],
            usdcContracts: cfg.usdcContracts,
            recipientAddress: input.recipientAddress,
            minRawAmount,
        });
        if (!check.matched) {
            return {
                ok: false,
                error: `La transacción en ${cfg.label} no transfirió al menos US$${(Number(minRawAmount) / 1_000_000).toFixed(2)} USDC a ${input.recipientAddress}.`,
            };
        }
        return {
            ok: true,
            txHash,
            paidUsd: Number(check.paidRawAmount) / 1_000_000,
        };
    } catch {
        return { ok: false, error: `Error de red verificando en ${cfg.label}. Reintenta en unos segundos.` };
    }
}
