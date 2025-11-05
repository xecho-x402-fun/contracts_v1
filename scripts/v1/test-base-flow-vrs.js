const hre = require("hardhat");

async function deployUUPSWithProxy(name, initArgs, signer) {
  const Impl = await hre.ethers.getContractFactory(name, signer);
  const fee = await signer.provider.getFeeData();
  const overrides = {
    maxFeePerGas: fee.maxFeePerGas ?? hre.ethers.parseUnits("30", "gwei"),
    maxPriorityFeePerGas: fee.maxPriorityFeePerGas ?? hre.ethers.parseUnits("2", "gwei"),
  };
  const impl = await Impl.deploy(overrides);
  await impl.waitForDeployment();
  const initData = Impl.interface.encodeFunctionData("initialize", initArgs);
  const Proxy = await hre.ethers.getContractFactory("ERC1967Proxy", signer);
  const proxy = await Proxy.deploy(await impl.getAddress(), initData, overrides);
  await proxy.waitForDeployment();
  return { implAddr: await impl.getAddress(), proxyAddr: await proxy.getAddress() };
}

async function main() {
  const [signer] = await hre.ethers.getSigners();
  if (!signer) throw new Error("No signer. Set PRIVATE_KEY (no 0x prefix).");

  const net = await hre.ethers.provider.getNetwork();
  const from = await signer.getAddress();
  console.log("Network:", net.chainId.toString());
  console.log("Signer :", from);

  // Env
  const USDC = process.env.USDC_ADDRESS || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  let FACILITATOR = process.env.FACILITATOR_PROXY;
  let FACTORY = process.env.FACTORY_PROXY;
  let SETTLER = process.env.SETTLER_ADDRESS;
  let TOKEN = process.env.REWARD_TOKEN;
  const COUNT = Number(process.env.COUNT || 5);
  const AMOUNT = hre.ethers.parseUnits(process.env.AMOUNT || "0.001", 6);
  const DELAY_MS = Number(process.env.DELAY_MS || 2000);
  const NAME = process.env.TOKEN_NAME || "xEcho Reward Token";
  const SYMBOL = process.env.TOKEN_SYMBOL || "XRWD";

  // Deploy facilitator if missing
  if (!FACILITATOR) {
    console.log("Deploying Facilitator...");
    const f = await deployUUPSWithProxy("FacilitatorSettlementProxyUpgradeable", [USDC], signer);
    FACILITATOR = f.proxyAddr;
    console.log("Facilitator:", FACILITATOR);
  } else {
    console.log("Using Facilitator:", FACILITATOR);
  }

  // Create settler if missing
  if (!SETTLER) {
    if (!FACTORY) {
      console.log("Deploy Settler Impl + Factory...");
      const impl = await (await hre.ethers.getContractFactory("Pay2MintSettlerUpgradeable", signer)).deploy();
      await impl.waitForDeployment();
      const fac = await deployUUPSWithProxy(
        "xEchoSettlerFactoryUpgradeable",
        [USDC, FACILITATOR, await impl.getAddress()],
        signer
      );
      FACTORY = fac.proxyAddr;
      console.log("Factory:", FACTORY);
    } else {
      console.log("Using Factory:", FACTORY);
    }
    const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", FACTORY, signer);
    console.log("Creating Pay2MintSettler...", { NAME, SYMBOL, payee: from });
    const tx = await factory.createPay2MintSettler({ name: NAME, symbol: SYMBOL, payee: from });
    const r = await tx.wait();
    for (const l of r.logs) {
      try {
        const ev = factory.interface.parseLog(l);
        if (ev && ev.name === "SettlerCreated") {
          SETTLER = ev.args.settler;
          TOKEN = ev.args.rewardToken;
        }
      } catch {}
    }
    if (!SETTLER) throw new Error("SettlerCreated event not found");
  }
  console.log("Settler:", SETTLER);
  if (TOKEN) console.log("Token  :", TOKEN);

  const facilitator = await hre.ethers.getContractAt(
    "FacilitatorSettlementProxyUpgradeable",
    FACILITATOR,
    signer
  );
  const usdc = await hre.ethers.getContractAt("IERC20", USDC, signer);

  const facUsdc = await facilitator.usdc();
  console.log("Facilitator USDC:", facUsdc);
  if (facUsdc.toLowerCase() !== USDC.toLowerCase()) throw new Error("Facilitator USDC mismatch");

  const bal = await usdc.balanceOf(from);
  const need = AMOUNT * BigInt(COUNT);
  console.log("USDC balance:", bal.toString(), "need:", need.toString());

  // EIP-3009 helper
  const { createTransferAuthorization } = require("../utils/eip3009");

  async function payOnce() {
    const valueStr = hre.ethers.formatUnits(AMOUNT, 6);
    const customNonce = hre.ethers.hexlify(hre.ethers.randomBytes(32));
    const auth = await createTransferAuthorization(
      signer,
      SETTLER,
      valueStr,
      Number(process.env.VALID_SECS || 3600),
      USDC,
      customNonce
    );

    console.log({ from: auth.from, to: auth.to, value: auth.value.toString(), validBefore: auth.validBefore, nonce: auth.nonce });

    // VRS overload (uint8 v, bytes32 r, bytes32 s)
    const tx = await facilitator.transferWithAuthorization(
      auth.from,
      auth.to,
      auth.value,
      auth.validAfter,
      auth.validBefore,
      auth.nonce,
      auth.v,
      auth.r,
      auth.s,
      { gasLimit: 7_000_000 }
    );
    return await tx.wait();
  }

  console.log(`Sending ${COUNT} payments of`, hre.ethers.formatUnits(AMOUNT, 6), "USDC each...");
  for (let i = 0; i < COUNT; i++) {
    const receipt = await payOnce();
    console.log(`#${i + 1} tx:`, receipt.hash);
    if (DELAY_MS > 0) await new Promise((r) => setTimeout(r, DELAY_MS));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

