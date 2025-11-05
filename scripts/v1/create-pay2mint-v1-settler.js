const hre = require("hardhat");

const CFG = {
  FACTORY_PROXY: process.env.FACTORY_PROXY,
  TOKEN_NAME: process.env.TOKEN_NAME || "xEcho Reward Token v1",
  TOKEN_SYMBOL: process.env.TOKEN_SYMBOL || "XRWDv1",
  FAIR_USDC_CAP: process.env.FAIR_USDC_CAP || "20000",  // default 20,000 USDC
};

async function main() {
  if (!CFG.FACTORY_PROXY) throw new Error("FACTORY_PROXY env is required");
  const [signer] = await hre.ethers.getSigners();

  const fairUsdcCap = hre.ethers.parseUnits(CFG.FAIR_USDC_CAP, 6);  // USDC 6 decimals

  console.log("📋 Create Pay2Mintv1Settler via Factory");
  console.log({
    TOKEN_NAME: CFG.TOKEN_NAME,
    TOKEN_SYMBOL: CFG.TOKEN_SYMBOL,
    PAYEE: signer.address,
    FAIR_USDC_CAP: hre.ethers.formatUnits(fairUsdcCap, 6) + " USDC",
  });

  const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", CFG.FACTORY_PROXY);

  const tx = await factory.createPay2Mintv1Settler({
    name: CFG.TOKEN_NAME,
    symbol: CFG.TOKEN_SYMBOL,
    payee: signer.address,
    fairUsdcCap: fairUsdcCap,
  });
  console.log("📤 TX:", tx.hash);
  const r = await tx.wait();
  const evt = r.logs.map(l => {
    try { return factory.interface.parseLog(l); } catch (_) { return null; }
  }).find(e => e && e.name === "SettlerCreated");

  if (evt) {
    const { payee, settler, rewardToken } = evt.args;
    console.log("✅ Created Pay2Mintv1Settler");
    console.log("  Payee:", payee);
    console.log("  Settler:", settler);
    console.log("  RewardToken:", rewardToken);

    console.log("\n📊 Settler Details:");
    const settlerContract = await hre.ethers.getContractAt("Pay2Mintv1SettlerUpgradeable", settler);

    const fairUsdcCap = await settlerContract.fairUsdcCap();
    const lpUsdcAmount = await settlerContract.lpUsdcAmount();
    const fairMintTokenPool = await settlerContract.fairMintTokenPool();
    const supplyCap = await settlerContract.supplyCap();

    console.log("  Fair USDC Cap:", hre.ethers.formatUnits(fairUsdcCap, 6), "USDC");
    console.log("  LP USDC Amount:", hre.ethers.formatUnits(lpUsdcAmount, 6), "USDC");
    console.log("  Fair Mint Token Pool:", hre.ethers.formatUnits(fairMintTokenPool, 18), "tokens");
    console.log("  Supply Cap:", hre.ethers.formatUnits(supplyCap, 18), "tokens");
  } else {
    console.log("⚠️  SettlerCreated event not found; check transaction logs:", r.hash);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
