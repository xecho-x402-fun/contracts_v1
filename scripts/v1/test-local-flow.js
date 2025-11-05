const hre = require("hardhat");

function bn(x) { return hre.ethers.getBigInt(x); }

async function deployUUPSWithProxy(name, initArgs) {
  const Impl = await hre.ethers.getContractFactory(name);
  const impl = await Impl.deploy();
  await impl.waitForDeployment();
  const implAddr = await impl.getAddress();
  const initData = Impl.interface.encodeFunctionData("initialize", initArgs);
  const Proxy = await hre.ethers.getContractFactory("ERC1967Proxy");
  const proxy = await Proxy.deploy(implAddr, initData);
  await proxy.waitForDeployment();
  const proxyAddr = await proxy.getAddress();
  return { implAddr, proxyAddr };
}

async function main() {
  const [deployer, payer, relayer] = await hre.ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Payer   :", payer.address);
  console.log("Relayer :", relayer.address);

  // 1) Deploy Mock USDC (EIP-3009-like)
  const USDC = await hre.ethers.getContractFactory("MockUSDC3009");
  const usdc = await USDC.deploy();
  await usdc.waitForDeployment();
  console.log("USDC:", await usdc.getAddress());

  // 2) Deploy Facilitator (UUPS impl+proxy)
  const facilitator = await deployUUPSWithProxy("FacilitatorSettlementProxyUpgradeable", [await usdc.getAddress()]);
  console.log("Facilitator proxy:", facilitator.proxyAddr);

  // 3) Deploy Pay2MintSettler impl
  const SettlerImpl = await hre.ethers.getContractFactory("Pay2MintSettlerUpgradeable");
  const settlerImpl = await SettlerImpl.deploy();
  await settlerImpl.waitForDeployment();
  const settlerImplAddr = await settlerImpl.getAddress();
  console.log("Settler impl:", settlerImplAddr);

  // 4) Deploy Factory (UUPS impl+proxy)
  const factory = await deployUUPSWithProxy("xEchoSettlerFactoryUpgradeable", [await usdc.getAddress(), facilitator.proxyAddr, settlerImplAddr]);
  console.log("Factory proxy:", factory.proxyAddr);

  // 5) Create a Pay2MintSettler via factory
  const factoryProxy = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", factory.proxyAddr);
  const txCreate = await factoryProxy.createPay2MintSettler({ name: "Test RWD", symbol: "TRWD", payee: deployer.address });
  const recCreate = await txCreate.wait();
  let settlerAddr, tokenAddr;
  for (const l of recCreate.logs) {
    try {
      const ev = factoryProxy.interface.parseLog(l);
      if (ev.name === "SettlerCreated") {
        settlerAddr = ev.args.settler;
        tokenAddr = ev.args.rewardToken;
      }
    } catch {}
  }
  console.log("Settler:", settlerAddr);
  console.log("Token  :", tokenAddr);

  const settler = await hre.ethers.getContractAt("Pay2MintSettlerUpgradeable", settlerAddr, deployer);
  console.log("Owner:", await settler.owner());

  // 7) Mint USDC to payer
  await (await usdc.mint(payer.address, 5_000_000n)).wait(); // 5 USDC (6 decimals)
  console.log("Payer USDC:", await usdc.balanceOf(payer.address));

  // 8) Simulate ERC3009 payment through Facilitator (2 times)
  const facilitatorProxy = await hre.ethers.getContractAt("FacilitatorSettlementProxyUpgradeable", facilitator.proxyAddr, relayer);

  async function payOnce(amount6) {
    const from = payer.address;
    const to = settlerAddr;
    const value = amount6;
    const validAfter = 0;
    const validBefore = Math.floor(Date.now() / 1000) + 3600;
    const nonce = hre.ethers.hexlify(hre.ethers.randomBytes(32));
    const v = 27, r = hre.ethers.ZeroHash, s = hre.ethers.ZeroHash; // ignored by mock
    const tx = await facilitatorProxy.transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s);
    await tx.wait();
  }

  await payOnce(1_000_000n); // 1 USDC
  await payOnce(2_000_000n); // 2 USDC

  // 8b) Also test legacy bytes-signature overload
  async function payOnceBytes(amount6) {
    const from = payer.address;
    const to = settlerAddr;
    const value = amount6;
    const validAfter = 0;
    const validBefore = Math.floor(Date.now() / 1000) + 3600;
    const nonce = hre.ethers.hexlify(hre.ethers.randomBytes(32));
    const signature = hre.ethers.hexlify(hre.ethers.randomBytes(65)); // mock ignores content
    const fn = "transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,bytes)";
    const tx = await facilitatorProxy[fn](from, to, value, validAfter, validBefore, nonce, signature);
    await tx.wait();
  }

  await payOnceBytes(500_000n); // 0.5 USDC via bytes overload

  // 9) Show results
  const token = await hre.ethers.getContractAt("contracts_source v1/RewardToken.sol:RewardToken", tokenAddr);
  const fairCount = await settler.fairCount();
  const payerRwd = await token.balanceOf(payer.address);
  const settlerUsdc = await usdc.balanceOf(settlerAddr);
  const payerUsdc = await usdc.balanceOf(payer.address);

  console.log("fairCount      =", fairCount.toString());
  console.log("payer RWD      =", payerRwd.toString());
  console.log("settler USDC   =", settlerUsdc.toString());
  console.log("payer USDC     =", payerUsdc.toString());
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
