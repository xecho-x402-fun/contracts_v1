const hre = require("hardhat");

async function main() {
  const proxyAddr = process.env.PROXY || "0x2eA24262736a56Bb5D04d304E43F705c135Ae050";

  console.log("📍 Checking proxy:", proxyAddr);

  // ERC1967 implementation slot
  const implSlot = "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

  const implBytes = await hre.ethers.provider.getStorage(proxyAddr, implSlot);
  const implAddr = "0x" + implBytes.slice(-40);

  console.log("Implementation address:", implAddr);

  // Check if proxy has been initialized
  const proxy = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", proxyAddr);

  try {
    const owner = await proxy.owner();
    console.log("Owner:", owner);

    const pay2MintImpl = await proxy.pay2MintSettlerImpl();
    console.log("pay2MintSettlerImpl:", pay2MintImpl);

    const cashbackImpl = await proxy.cashbackSettlerImpl();
    console.log("cashbackSettlerImpl:", cashbackImpl);

    const feeForwardingImpl = await proxy.feeForwardingSettlerImpl();
    console.log("feeForwardingSettlerImpl:", feeForwardingImpl);
  } catch (e) {
    console.error("Error reading proxy state:", e.message);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
