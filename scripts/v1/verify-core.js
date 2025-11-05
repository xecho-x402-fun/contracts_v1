const hre = require("hardhat");

async function verifyImpl(address, contractPathAndName) {
  console.log(`Verifying impl: ${address} (${contractPathAndName})`);
  await hre.run("verify:verify", {
    address,
    contract: contractPathAndName,
  });
}

async function verifyProxy(address, impl, initData) {
  console.log(`Verifying proxy: ${address} (impl=${impl})`);
  await hre.run("verify:verify", {
    address,
    constructorArguments: [impl, initData],
    contract: "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy",
  });
}

async function main() {
  const USDC = process.env.USDC_ADDRESS || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

  const FAC_IMPL = process.env.FACILITATOR_IMPL;
  const FAC_PROXY = process.env.FACILITATOR_PROXY;

  const FACT_IMPL = process.env.FACTORY_IMPL;
  const FACT_PROXY = process.env.FACTORY_PROXY;

  const SETTLER_IMPL = process.env.SETTLER_IMPL;

  // Facilitator impl
  if (FAC_IMPL) {
    await verifyImpl(
      FAC_IMPL,
      "contracts_source v1/FacilitatorSettlementProxyUpgradeable.sol:FacilitatorSettlementProxyUpgradeable"
    );
  }

  // Facilitator proxy (constructor: impl, initData)
  if (FAC_PROXY && FAC_IMPL) {
    const facIface = new hre.ethers.Interface([
      "function initialize(address usdc) external",
    ]);
    const initFac = facIface.encodeFunctionData("initialize", [USDC]);
    await verifyProxy(FAC_PROXY, FAC_IMPL, initFac);
  }

  // Settler impl
  if (SETTLER_IMPL) {
    await verifyImpl(
      SETTLER_IMPL,
      "contracts_source v1/settlers/Pay2MintSettlerUpgradeable.sol:Pay2MintSettlerUpgradeable"
    );
  }

  // Factory impl
  if (FACT_IMPL) {
    await verifyImpl(
      FACT_IMPL,
      "contracts_source v1/factory/xEchoSettlerFactoryUpgradeable.sol:xEchoSettlerFactoryUpgradeable"
    );
  }

  // Factory proxy
  if (FACT_PROXY && FACT_IMPL && FAC_PROXY && SETTLER_IMPL) {
    const factIface = new hre.ethers.Interface([
      "function initialize(address usdc,address facilitator,address settlerImpl) external",
    ]);
    const initFact = factIface.encodeFunctionData("initialize", [USDC, FAC_PROXY, SETTLER_IMPL]);
    await verifyProxy(FACT_PROXY, FACT_IMPL, initFact);
  }

  console.log("Done. If some parts were skipped, ensure required envs are set.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

