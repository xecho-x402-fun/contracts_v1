const { ethers } = require("hardhat");

/**
 * EIP-3009 Transfer Authorization Signing Utilities
 * For USDC on Base Mainnet
 */

// USDC EIP-712 Domain on Base Mainnet
const USDC_DOMAIN = {
  name: "USD Coin",
  version: "2",
  chainId: 8453, // Base Mainnet
  verifyingContract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
};

// EIP-712 Types for transferWithAuthorization
const TRANSFER_WITH_AUTHORIZATION_TYPEHASH = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
};

/**
 * Generate a random nonce (bytes32)
 */
function generateNonce() {
  return ethers.hexlify(ethers.randomBytes(32));
}

/**
 * Sign a transferWithAuthorization message
 * @param {ethers.Signer} signer - The signer (USDC holder)
 * @param {string} from - From address (must match signer)
 * @param {string} to - To address (vault address)
 * @param {BigInt|string} value - Amount in USDC decimals (6 decimals)
 * @param {number} validAfter - Valid after timestamp (0 for immediate)
 * @param {number} validBefore - Valid before timestamp
 * @param {string} nonce - 32-byte hex nonce
 * @returns {Promise<{v, r, s, signature}>}
 */
async function signTransferAuthorization(
  signer,
  from,
  to,
  value,
  validAfter,
  validBefore,
  nonce,
  usdcAddressOverride
) {
  // Ensure from matches signer address
  const signerAddress = await signer.getAddress();
  if (signerAddress.toLowerCase() !== from.toLowerCase()) {
    throw new Error(`Signer address ${signerAddress} does not match from ${from}`);
  }

  const message = {
    from,
    to,
    value: value.toString(),
    validAfter,
    validBefore,
    nonce,
  };

  // Use static, known-good domain for Base USDC
  const signature = await signer.signTypedData(USDC_DOMAIN, TRANSFER_WITH_AUTHORIZATION_TYPEHASH, message);

  // Split signature into v, r, s components (USDC requires this format)
  const sig = ethers.Signature.from(signature);

  return {
    v: sig.v,
    r: sig.r,
    s: sig.s,
    signature, // Full signature (0x...) for reference
    message,
  };
}

/**
 * Create a transfer authorization with default parameters
 * @param {ethers.Signer} signer - The signer (USDC holder)
 * @param {string} to - Vault address
 * @param {string} valueUSDC - Amount in USDC (e.g., "0.001")
 * @param {number} validityDuration - Validity duration in seconds (default: 1 hour)
 */
async function createTransferAuthorization(
  signer,
  to,
  valueUSDC,
  validityDuration = 3600,
  usdcAddressOverride,
  nonceOverride
) {
  const from = await signer.getAddress();
  const value = ethers.parseUnits(valueUSDC, 6); // USDC has 6 decimals
  const validAfter = 0; // Valid immediately
  const validBefore = Math.floor(Date.now() / 1000) + validityDuration;
  const nonce = nonceOverride || generateNonce();

  const { v, r, s, signature } = await signTransferAuthorization(
    signer,
    from,
    to,
    value,
    validAfter,
    validBefore,
    nonce,
    usdcAddressOverride
  );

  return {
    from,
    to,
    value,
    validAfter,
    validBefore,
    nonce,
    v,
    r,
    s,
    signature,
  };
}

module.exports = {
  USDC_DOMAIN,
  TRANSFER_WITH_AUTHORIZATION_TYPEHASH,
  generateNonce,
  signTransferAuthorization,
  createTransferAuthorization,
};
