const hre = require("hardhat");

function bn(x) { return hre.ethers.getBigInt(x); }

async function main() {
  const [signer] = await hre.ethers.getSigners();
  const net = await hre.ethers.provider.getNetwork();
  console.log("Network:", net.chainId.toString());
  console.log("Signer :", signer.address);

  // Required envs
  const USDC = process.env.USDC_ADDRESS; // e.g. Base Sepolia USDC
  const FACILITATOR = process.env.FACILITATOR_PROXY; // deployed via v1:deploy:core:sepolia

  if (!USDC || !FACILITATOR) {
    throw new Error("USDC_ADDRESS and FACILITATOR_PROXY envs are required");
  }

  // Settler: use existing or create via factory
  let settlerAddr = process.env.SETTLER_ADDRESS;
  let tokenAddr = process.env.REWARD_TOKEN;
  const factoryProxyAddr = process.env.FACTORY_PROXY;

  if (!settlerAddr) {
    if (!factoryProxyAddr) throw new Error("Either SETTLER_ADDRESS or FACTORY_PROXY must be provided");
    const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", factoryProxyAddr);

    // Parameters (override via env when needed)
    const cfg = { name: process.env.TOKEN_NAME || "xEcho Reward Token", symbol: process.env.TOKEN_SYMBOL || "XRWD", payee: signer.address };
    console.log("Creating Pay2MintSettler via Factory...", cfg);
    const tx = await factory.createPay2MintSettler(cfg);
    const r = await tx.wait();
    for (const l of r.logs) {
      try {
        const ev = factory.interface.parseLog(l);
        if (ev.name === "SettlerCreated") {
          settlerAddr = ev.args.settler;
          tokenAddr = ev.args.rewardToken;
        }
      } catch {}
    }
    if (!settlerAddr) throw new Error("SettlerCreated event not found");
  }

  console.log("Settler:", settlerAddr);
  if (tokenAddr) console.log("RewardToken:", tokenAddr);

  const facilitator = await hre.ethers.getContractAt("FacilitatorSettlementProxyUpgradeable", FACILITATOR);
  const usdc = await hre.ethers.getContractAt("IERC20", USDC);
  const settler = await hre.ethers.getContractAt("Pay2MintSettlerUpgradeable", settlerAddr);
  const token = tokenAddr ? await hre.ethers.getContractAt("contracts_source v1/RewardToken.sol:RewardToken", tokenAddr) : null;

  // Prepare EIP-3009 typed data for Base Sepolia
  const value = hre.ethers.parseUnits(process.env.AMOUNT || "0.001", 6);
  const validAfter = 0;
  const validBefore = Math.floor(Date.now() / 1000) + Number(process.env.VALID_SECS || 3600);
  const nonce = hre.ethers.hexlify(hre.ethers.randomBytes(32));

  const domain = {
    name: process.env.USDC_NAME || "USD Coin",
    version: process.env.USDC_VERSION || "2",
    chainId: Number(process.env.CHAIN_ID || net.chainId),
    verifyingContract: USDC,
  };

  const types = {
    TransferWithAuthorization: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" },
      { name: "validBefore", type: "uint256" },
      { name: "nonce", type: "bytes32" },
    ],
  };

  const message = { from: signer.address, to: settlerAddr, value, validAfter, validBefore, nonce };
  const signature = await signer.signTypedData(domain, types, message);
  const sig = hre.ethers.Signature.from(signature);

  console.log("Sending payment via Facilitator (VRS)...");
  const txPay = await facilitator.transferWithAuthorization(
    signer.address,
    settlerAddr,
    value,
    validAfter,
    validBefore,
    nonce,
    sig.v,
    sig.r,
    sig.s
  );
  await txPay.wait();

  const fc = await settler.fairCount();
  console.log("fairCount:", fc.toString());
  console.log("USDC payer :", (await usdc.balanceOf(signer.address)).toString());
  console.log("USDC settler:", (await usdc.balanceOf(settlerAddr)).toString());
  if (token) console.log("RWD payer :", (await token.balanceOf(signer.address)).toString());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
