# xEcho Contracts (v1‑only)

Programmable settlement contracts for USDC (EIP‑3009) on Base. This repository contains only the v1 code under `contracts_source v1` and v1 scripts.

## Components

- FacilitatorSettlementProxyUpgradeable: Forwards USDC EIP‑3009 transferWithAuthorization and, if the recipient implements ISettler, invokes settlementCallback atomically.
- xEchoSettlerFactoryUpgradeable: Deploys settlers as UUPS proxies and (when needed) a companion RewardToken.
- Settlers:
  - Pay2MintSettlerUpgradeable: 3‑phase flow (Mint → Launch with Uniswap V3 → Earn).
  - Pay2Mintv1SettlerUpgradeable: v1 variant using USDC cap and fixed LP amount.
  - CashbackSettlerUpgradeable: Cashback for the first N payments, then forward remainder.
  - FeeForwardingSettlerUpgradeable: Skim small fee to feeRecipient and forward remainder.
- RewardToken: ERC20 with transfer gating until the launch phase enables transfers.

## Prerequisites

- Node.js 18+ and npm
- Hardhat 2.22+
- A wallet private key with Base network funds

## Setup

- Install dependencies: `npm install`
- Configure environment in `.env` (examples below):
  - `PRIVATE_KEY`: hex private key without 0x
  - `BASE_RPC_URL`: Base RPC (default: https://mainnet.base.org)
  - `BASE_SEPOLIA_RPC_URL`: Base Sepolia RPC
  - `ETHERSCAN_API_KEY` or `BASESCAN_API_KEY`: verification key
  - Optional script vars (see scripts): `USDC_ADDRESS`, `FACTORY_PROXY`, `FACILITATOR_PROXY`

## Build

- Compile: `npm run compile`
- Clean: `npm run clean`

## Deploy (examples)

- Deploy core (Facilitator, settler impls, factory):
  - Base: `npm run v1:deploy:core:base`
  - Sepolia: `npm run v1:deploy:core:sepolia`

- Set/upgrade factory implementations:
  - `npm run v1:set:impls:base`
  - `npm run v1:upgrade:base:settlerFactory`

- Create settlers via factory:
  - Pay2Mint: `npm run v1:create:pay2mint:base`
  - Pay2Mint v1: `npm run v1:create:pay2mintv1:base`
  - Cashback / Fee: `npm run v1:create:cashback:base`, `npm run v1:create:fee:base`

## Directory Layout

- contracts_source v1: all v1 Solidity sources (interfaces, factory, settlers, proxy, mocks)
- scripts/v1: deployment and utility scripts for v1
- scripts/utils/eip3009.js: EIP‑712 helpers for USDC authorization signing

## Notes

- EIP‑3009 signing assumes Base USDC (verifyingContract 0x8335…2913). Override via env where applicable.
- Uniswap V3 position manager address is set for Base; adjust in production if necessary.
- RewardToken transfers remain gated until settlers enable transfers at launch.

## License

MIT
