const hre = require("hardhat");

// Defaults for Base Mainnet unless overridden via env
const DEFAULTS = {
  USDC: process.env.USDC_ADDRESS || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
};

async function deployUUPSWithProxy(ImplFactory, initArgs = []) {
  const impl = await ImplFactory.deploy();
  await impl.waitForDeployment();
  const implAddr = await impl.getAddress();

  const initData = ImplFactory.interface.encodeFunctionData("initialize", initArgs);
  const ERC1967Proxy = await hre.ethers.getContractFactory("ERC1967Proxy");
  const proxy = await ERC1967Proxy.deploy(implAddr, initData);
  await proxy.waitForDeployment();
  const proxyAddr = await proxy.getAddress();

  return { implAddr, proxyAddr };
}

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("📍 Deployer:", deployer.address);

  console.log("\n🔧 Config:");
  console.log("  USDC:", DEFAULTS.USDC);

  // 1) FacilitatorSettlementProxyUpgradeable (UUPS)
  console.log("\n1️⃣  Deploy FacilitatorSettlementProxyUpgradeable (impl + proxy)");
  const Facilitator = await hre.ethers.getContractFactory("FacilitatorSettlementProxyUpgradeable");
  const facilitator = await deployUUPSWithProxy(Facilitator, [DEFAULTS.USDC]);
  console.log("   Impl:", facilitator.implAddr);
  console.log("   Proxy:", facilitator.proxyAddr);

  // 2) Pay2MintSettlerUpgradeable (impl only; instantiated via Factory later)
  console.log("\n2️⃣  Deploy Pay2MintSettlerUpgradeable (impl only)");
  const SettlerImpl = await hre.ethers.getContractFactory("Pay2MintSettlerUpgradeable");
  const settlerImpl = await SettlerImpl.deploy();
  await settlerImpl.waitForDeployment();
  const settlerImplAddr = await settlerImpl.getAddress();
  console.log("   Impl:", settlerImplAddr);

  // 3) CashbackSettlerUpgradeable (impl only)
  console.log("\n3️⃣  Deploy CashbackSettlerUpgradeable (impl only)");
  const CashbackImpl = await hre.ethers.getContractFactory("CashbackSettlerUpgradeable");
  const cashbackImpl = await CashbackImpl.deploy();
  await cashbackImpl.waitForDeployment();
  const cashbackImplAddr = await cashbackImpl.getAddress();
  console.log("   Impl:", cashbackImplAddr);

  // 4) FeeForwardingSettlerUpgradeable (impl only)
  console.log("\n4️⃣  Deploy FeeForwardingSettlerUpgradeable (impl only)");
  const FeeForwardingImpl = await hre.ethers.getContractFactory("FeeForwardingSettlerUpgradeable");
  const feeForwardingImpl = await FeeForwardingImpl.deploy();
  await feeForwardingImpl.waitForDeployment();
  const feeForwardingImplAddr = await feeForwardingImpl.getAddress();
  console.log("   Impl:", feeForwardingImplAddr);

  // 5) xEchoSettlerFactoryUpgradeable (UUPS)
  console.log("\n5️⃣  Deploy xEchoSettlerFactoryUpgradeable (impl + proxy)");
  const Factory = await hre.ethers.getContractFactory("xEchoSettlerFactoryUpgradeable");
  const factory = await deployUUPSWithProxy(Factory, [DEFAULTS.USDC, facilitator.proxyAddr, settlerImplAddr]);
  console.log("   Impl:", factory.implAddr);
  console.log("   Proxy:", factory.proxyAddr);

  // Verify owner
  console.log("\n6️⃣  Verify Factory Owner");
  const factoryContract = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", factory.proxyAddr);
  const owner = await factoryContract.owner();
  console.log("   Factory owner:", owner);
  console.log("   Deployer:", deployer.address);
  console.log("   Match:", owner.toLowerCase() === deployer.address.toLowerCase());

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    console.error("❌ ERROR: Owner mismatch! Cannot proceed.");
    return;
  }

  // 7) Set CashbackSettler and FeeForwardingSettler implementations in Factory
  console.log("\n7️⃣  Set additional Settler implementations in Factory");

  console.log("   Setting CashbackSettler impl...");
  const tx1 = await factoryContract.setCashbackSettlerImpl(cashbackImplAddr);
  await tx1.wait();
  console.log("   ✅ CashbackSettler impl set:", cashbackImplAddr);

  console.log("   Setting FeeForwardingSettler impl...");
  const tx2 = await factoryContract.setFeeForwardingSettlerImpl(feeForwardingImplAddr);
  await tx2.wait();
  console.log("   ✅ FeeForwardingSettler impl set:", feeForwardingImplAddr);

  // 8) Verify final state
  console.log("\n8️⃣  Verify Final State");
  const cashbackImplRead = await factoryContract.cashbackSettlerImpl();
  console.log("   cashbackSettlerImpl:", cashbackImplRead);
  console.log("   Matches expected:", cashbackImplRead.toLowerCase() === cashbackImplAddr.toLowerCase());

  const feeForwardingImplRead = await factoryContract.feeForwardingSettlerImpl();
  console.log("   feeForwardingSettlerImpl:", feeForwardingImplRead);
  console.log("   Matches expected:", feeForwardingImplRead.toLowerCase() === feeForwardingImplAddr.toLowerCase());

  console.log("\n🎉 Deployed Addresses");
  console.log("FacilitatorSettlementProxy (proxy):  ", facilitator.proxyAddr);
  console.log("FacilitatorSettlementProxy (impl):   ", facilitator.implAddr);
  console.log("Pay2MintSettler (impl):              ", settlerImplAddr);
  console.log("CashbackSettler (impl):              ", cashbackImplAddr);
  console.log("FeeForwardingSettler (impl):         ", feeForwardingImplAddr);
  console.log("xEchoSettlerFactory (proxy):         ", factory.proxyAddr);
  console.log("xEchoSettlerFactory (impl):          ", factory.implAddr);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
