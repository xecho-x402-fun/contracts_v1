const hre = require("hardhat");

const NAME_MAP = {
  facilitator: "FacilitatorSettlementProxyUpgradeable",
  factory: "xEchoSettlerFactoryUpgradeable",
  settler: "Pay2MintSettlerUpgradeable",
};

async function main() {
  const proxy = process.env.PROXY;
  const which = (process.env.CONTRACT || "").toLowerCase();
  const name = NAME_MAP[which];
  if (!proxy || !name) {
    throw new Error("Usage: CONTRACT=[facilitator|factory|settler] PROXY=0x... hardhat run scripts/v1/upgrade-uups.js --config hardhat.v1.config.js --network ...");
  }

  console.log(`🔧 Upgrading ${name} at proxy ${proxy}`);
  const Impl = await hre.ethers.getContractFactory(name);
  const impl = await Impl.deploy();
  await impl.waitForDeployment();
  const implAddr = await impl.getAddress();
  console.log("  New impl:", implAddr);

  // call upgradeTo via the proxy (must be owner)
  const proxyAs = Impl.attach(proxy);
  const tx = await proxyAs.upgradeTo(implAddr);
  console.log("📤 TX:", tx.hash);
  await tx.wait();
  console.log("✅ Upgrade complete");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

