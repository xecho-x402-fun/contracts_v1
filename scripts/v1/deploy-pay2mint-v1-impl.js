const hre = require("hardhat");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("📍 Deployer:", deployer.address);

  console.log("\n🚀 Deploy Pay2Mintv1SettlerUpgradeable (implementation only)");

  const Settlerv1Impl = await hre.ethers.getContractFactory("Pay2Mintv1SettlerUpgradeable");
  const settlerv1Impl = await Settlerv1Impl.deploy();
  await settlerv1Impl.waitForDeployment();
  const settlerv1ImplAddr = await settlerv1Impl.getAddress();

  console.log("✅ Deployed");
  console.log("   Implementation:", settlerv1ImplAddr);

  console.log("\n💡 Next steps:");
  console.log("   1. Upgrade Factory with this implementation:");
  console.log(`      FACTORY_PROXY=0x... PAY2MINT_V1_IMPL=${settlerv1ImplAddr} npm run v1:upgrade:base:settlerFactory`);
  console.log("   ");
  console.log("   2. Or manually call setPay2Mintv1SettlerImpl on Factory");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
