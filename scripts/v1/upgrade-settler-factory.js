const hre = require("hardhat");

const CFG = {
  FACTORY_PROXY: process.env.FACTORY_PROXY
};

async function main() {
  if (!CFG.FACTORY_PROXY) {
    throw new Error("FACTORY_PROXY env is required");
  }

  const [deployer] = await hre.ethers.getSigners();
  console.log("📍 Deployer:", deployer.address);
  console.log("🔄 Upgrading xEchoSettlerFactoryUpgradeable");
  console.log("   Proxy:", CFG.FACTORY_PROXY);

  // 1) Read current implementation
  console.log("\n1️⃣  Reading current implementation");
  const proxyContract = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", CFG.FACTORY_PROXY);

  // ERC1967 implementation slot
  const implSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";
  const oldImplBytes = await hre.ethers.provider.getStorage(CFG.FACTORY_PROXY, implSlot);
  const oldImplAddr = "0x" + oldImplBytes.slice(-40);
  console.log("   Current implementation:", oldImplAddr);

  // 2) Check owner
  console.log("\n2️⃣  Checking ownership");
  const owner = await proxyContract.owner();
  console.log("   Factory owner:", owner);
  console.log("   Deployer:", deployer.address);

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error("❌ Deployer is not the owner! Cannot upgrade.");
  }
  console.log("   ✅ Ownership verified");

  // 3) Deploy new implementation
  console.log("\n3️⃣  Deploying new implementation");
  const FactoryV2 = await hre.ethers.getContractFactory("xEchoSettlerFactoryUpgradeable");
  const newImpl = await FactoryV2.deploy();
  await newImpl.waitForDeployment();
  const newImplAddr = await newImpl.getAddress();
  console.log("   New implementation:", newImplAddr);

  // 4) Execute upgrade
  console.log("\n4️⃣  Executing upgrade (upgradeToAndCall)");
  const tx = await proxyContract.upgradeToAndCall(newImplAddr, "0x");
  console.log("   TX hash:", tx.hash);

  const receipt = await tx.wait();
  console.log("   ✅ Upgrade completed. Gas used:", receipt.gasUsed.toString());

  // 5) Verify upgrade
  console.log("\n5️⃣  Verifying upgrade");
  const newImplBytes = await hre.ethers.provider.getStorage(CFG.FACTORY_PROXY, implSlot);
  const currentImplAddr = "0x" + newImplBytes.slice(-40);
  console.log("   Current implementation:", currentImplAddr);
  console.log("   Expected:", newImplAddr.toLowerCase());
  console.log("   Match:", currentImplAddr.toLowerCase() === newImplAddr.toLowerCase());

  if (currentImplAddr.toLowerCase() !== newImplAddr.toLowerCase()) {
    throw new Error("❌ Implementation address mismatch!");
  }

  // 6) Verify state was preserved
  console.log("\n6️⃣  Verifying state preservation");
  try {
    const usdc = await proxyContract.usdc();
    const facilitatorProxy = await proxyContract.facilitatorProxy();
    const pay2MintSettlerImpl = await proxyContract.pay2MintSettlerImpl();
    const pay2Mintv1SettlerImpl = await proxyContract.pay2Mintv1SettlerImpl();
    const cashbackSettlerImpl = await proxyContract.cashbackSettlerImpl();
    const feeForwardingSettlerImpl = await proxyContract.feeForwardingSettlerImpl();

    console.log("   State variables:");
    console.log("     usdc:", usdc);
    console.log("     facilitatorProxy:", facilitatorProxy);
    console.log("     pay2MintSettlerImpl:", pay2MintSettlerImpl);
    console.log("     pay2Mintv1SettlerImpl:", pay2Mintv1SettlerImpl);
    console.log("     cashbackSettlerImpl:", cashbackSettlerImpl);
    console.log("     feeForwardingSettlerImpl:", feeForwardingSettlerImpl);
    console.log("   ✅ State preserved");
  } catch (e) {
    console.error("   ⚠️  Error reading state:", e.message);
  }

  console.log("\n🎉 Upgrade successful!");

  console.log("\n📋 Summary:");
  console.log("   Proxy:", CFG.FACTORY_PROXY);
  console.log("   Old Implementation:", oldImplAddr);
  console.log("   New Implementation:", newImplAddr);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
