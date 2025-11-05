const hre = require("hardhat");

// EIP-1967 implementation slot
const IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

async function getImpl(proxy) {
  // Use raw JSON-RPC to be compatible with ethers v6 + Hardhat provider
  const slotVal = await hre.network.provider.send("eth_getStorageAt", [
    proxy,
    IMPL_SLOT,
    "latest",
  ]);
  const addr = hre.ethers.getAddress("0x" + slotVal.slice(26));
  return addr;
}

async function main() {
  const proxies = [];
  const args = process.argv.slice(2).filter(Boolean);

  // Accept env vars or CLI args
  const envCandidates = [
    process.env.FACILITATOR_PROXY,
    process.env.FACTORY_PROXY,
    process.env.SETTLER_PROXY,
    process.env.PROXY,
  ].filter(Boolean);

  if (args.length === 0 && envCandidates.length === 0) {
    console.error(
      "Provide proxy addresses via CLI args or env (FACILITATOR_PROXY/FACTORY_PROXY/SETTLER_PROXY/PROXY)."
    );
    process.exit(1);
  }

  proxies.push(...envCandidates, ...args);

  for (const p of proxies) {
    const impl = await getImpl(p);
    console.log(`${p} -> impl ${impl}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
