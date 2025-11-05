const hre = require("hardhat");

const CFG = {
  FACTORY_PROXY: process.env.FACTORY_PROXY,
};

async function main() {
  if (!CFG.FACTORY_PROXY) throw new Error("FACTORY_PROXY env is required");
  const [signer] = await hre.ethers.getSigners();

  console.log("📋 Create FeeForwardingSettler via Factory");
  console.log({
    PAYEE: signer.address,
  });

  const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", CFG.FACTORY_PROXY);

  const tx = await factory.createFeeForwardingSettler({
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
