const hre = require("hardhat");

const IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc";

async function readImpl(proxy) {
  const slotVal = await hre.network.provider.send("eth_getStorageAt", [
    proxy,
    IMPL_SLOT,
    "latest",
  ]);
  return hre.ethers.getAddress("0x" + slotVal.slice(26));
}

async function tryVerify(params) {
  try {
    await hre.run("verify:verify", params);
    console.log("Verified:", params.address);
  } catch (e) {
    const msg = String(e && e.message || e);
    if (msg.includes("Already Verified") || msg.includes("Contract source code already verified")) {
      console.log("Already verified:", params.address);
    } else {
      console.log("Verify failed for", params.address, "→", msg);
    }
  }
}

async function main() {
  const USDC = process.env.USDC_ADDRESS || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

  const FAC_PROXY = process.env.FACILITATOR_PROXY;
  const FACT_PROXY = process.env.FACTORY_PROXY;
  const SETT_PROXY = process.env.SETTLER_PROXY || process.env.SETTLER_ADDRESS;

  if (!FAC_PROXY && !FACT_PROXY && !SETT_PROXY) {
    console.error("Provide at least one proxy via env: FACILITATOR_PROXY / FACTORY_PROXY / SETTLER_PROXY");
    process.exit(1);
  }

  // Facilitator
  if (FAC_PROXY) {
    const facImpl = process.env.FACILITATOR_IMPL || await readImpl(FAC_PROXY);
    // Verify impl
    await tryVerify({
      address: facImpl,
      contract: "contracts_source v1/FacilitatorSettlementProxyUpgradeable.sol:FacilitatorSettlementProxyUpgradeable",
    });
    // Verify proxy
    const facIface = new hre.ethers.Interface(["function initialize(address)"]);
    const initFac = facIface.encodeFunctionData("initialize", [USDC]);
    await tryVerify({
      address: FAC_PROXY,
      constructorArguments: [facImpl, initFac],
      contract: "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy",
    });
  }

  // Factory
  if (FACT_PROXY) {
    const factImpl = process.env.FACTORY_IMPL || await readImpl(FACT_PROXY);
    // Verify impl
    await tryVerify({
      address: factImpl,
      contract: "contracts_source v1/factory/xEchoSettlerFactoryUpgradeable.sol:xEchoSettlerFactoryUpgradeable",
    });
    // Read init args from proxy
    const factory = await hre.ethers.getContractAt(
      [
        "function usdc() view returns (address)",
        "function facilitatorProxy() view returns (address)",
        "function pay2MintSettlerImpl() view returns (address)",
      ],
      FACT_PROXY
    );
    const fUsdc = await factory.usdc();
    const fFac = await factory.facilitatorProxy();
    const fSettImpl = await factory.pay2MintSettlerImpl();
    const factIface = new hre.ethers.Interface([
      "function initialize(address,address,address)",
    ]);
    const initFact = factIface.encodeFunctionData("initialize", [fUsdc, fFac, fSettImpl]);
    await tryVerify({
      address: FACT_PROXY,
      constructorArguments: [factImpl, initFact],
      contract: "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy",
    });
  }

  // Settler
  if (SETT_PROXY) {
    const settImpl = process.env.SETTLER_IMPL || await readImpl(SETT_PROXY);
    // Verify impl
    await tryVerify({
      address: settImpl,
      contract: "contracts_source v1/settlers/Pay2MintSettlerUpgradeable.sol:Pay2MintSettlerUpgradeable",
    });
    // Read init args from proxy (facilitatorProxy, owner, usdc, token)
    const sett = await hre.ethers.getContractAt(
      [
        "function facilitatorProxy() view returns (address)",
        "function owner() view returns (address)",
        "function usdc() view returns (address)",
        "function token() view returns (address)",
      ],
      SETT_PROXY
    );
    const sFac = await sett.facilitatorProxy();
    const sOwner = await sett.owner();
    const sUsdc = await sett.usdc();
    const sToken = await sett.token();
    const settIface = new hre.ethers.Interface([
      "function initialize(address,address,address,address)",
    ]);
    const initSett = settIface.encodeFunctionData("initialize", [sFac, sOwner, sUsdc, sToken]);
    await tryVerify({
      address: SETT_PROXY,
      constructorArguments: [settImpl, initSett],
      contract: "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol:ERC1967Proxy",
    });

    // Optional: verify RewardToken (constructor: name,symbol,initialOwner=factory proxy)
    const FACT_PROXY_ENV = process.env.FACTORY_PROXY;
    if (FACT_PROXY_ENV) {
      const token = await hre.ethers.getContractAt(
        ["function name() view returns (string)", "function symbol() view returns (string)"],
        sToken
      );
      const name = await token.name();
      const symbol = await token.symbol();
      await tryVerify({
        address: sToken,
        constructorArguments: [name, symbol, FACT_PROXY_ENV],
      });
    }
  }

  console.log("Verification run complete.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

