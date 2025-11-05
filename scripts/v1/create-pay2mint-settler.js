const hre = require("hardhat");

const CFG = {
  FACTORY_PROXY: process.env.FACTORY_PROXY,
  TOKEN_NAME: process.env.TOKEN_NAME || "xEcho Reward Token",
  TOKEN_SYMBOL: process.env.TOKEN_SYMBOL || "XRWD",
};

function calcFairMintPerPayment(supplyCap, fairMintPortionPct) {
  const portion = hre.ethers.getBigInt(supplyCap) * BigInt(fairMintPortionPct) / BigInt(100);
  return (portion / BigInt(1000)).toString(); // fairCap is fixed 1000
}

function calcLpReserve(supplyCap, lpPortionPct) {
  return (hre.ethers.getBigInt(supplyCap) * BigInt(lpPortionPct) / BigInt(100)).toString();
}

async function main() {
  if (!CFG.FACTORY_PROXY) throw new Error("FACTORY_PROXY env is required");
  const [signer] = await hre.ethers.getSigners();

  console.log("📋 Create Pay2MintSettler via Factory");
  console.log({
    TOKEN_NAME: CFG.TOKEN_NAME,
    TOKEN_SYMBOL: CFG.TOKEN_SYMBOL,
    PAYEE: signer.address,
  });

  const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", CFG.FACTORY_PROXY);

  const tx = await factory.createPay2MintSettler({
    name: CFG.TOKEN_NAME,
    symbol: CFG.TOKEN_SYMBOL,
    payee: signer.address,
  });
  console.log("📤 TX:", tx.hash);
  const r = await tx.wait();
  const evt = r.logs.map(l => {
    try { return factory.interface.parseLog(l); } catch (_) { return null; }
  }).find(e => e && e.name === "SettlerCreated");

  if (evt) {
    const { payee, settler, rewardToken } = evt.args;
    console.log("✅ Created");
    console.log("  Payee:", payee);
    console.log("  Settler:", settler);
    console.log("  RewardToken:", rewardToken);
  } else {
    console.log("⚠️  SettlerCreated event not found; check transaction logs:", r.hash);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
