const hre = require("hardhat");

const CFG = {
  FACTORY_PROXY: process.env.FACTORY_PROXY,
  PAY2MINT_IMPL: process.env.PAY2MINT_IMPL,
  PAY2MINT_V1_IMPL: process.env.PAY2MINT_V1_IMPL,
  CASHBACK_IMPL: process.env.CASHBACK_IMPL,
  FEE_FORWARDING_IMPL: process.env.FEE_FORWARDING_IMPL,
};

async function main() {
  if (!CFG.FACTORY_PROXY) {
    throw new Error("FACTORY_PROXY env is required");
  }

  const [deployer] = await hre.ethers.getSigners();
  console.log("📍 Deployer:", deployer.address);
  console.log("🔧 Setting Settler Implementations");
  console.log("   Factory Proxy:", CFG.FACTORY_PROXY);

  const factory = await hre.ethers.getContractAt("xEchoSettlerFactoryUpgradeable", CFG.FACTORY_PROXY);

  // 1) Check owner
  console.log("\n1️⃣  Checking ownership");
  const owner = await factory.owner();
  console.log("   Factory owner:", owner);
  console.log("   Deployer:", deployer.address);

  if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
    throw new Error("❌ Deployer is not the owner! Cannot set implementations.");
  }
  console.log("   ✅ Ownership verified");

  // 2) Read current state
  console.log("\n2️⃣  Current Implementation Addresses");

  let currentPay2Mint;
  let currentPay2MintV1;
  let currentCashback;
  let currentFeeForwarding;
  let isOldVersion = false;

  try {
    currentPay2Mint = await factory.pay2MintSettlerImpl();
    console.log("   pay2MintSettlerImpl:        ", currentPay2Mint);
  } catch (e) {
    console.log("   pay2MintSettlerImpl:         ⚠️  Unable to read (old version?)");
  }

  try {
    currentPay2MintV1 = await factory.pay2Mintv1SettlerImpl();
    console.log("   pay2Mintv1SettlerImpl:      ", currentPay2MintV1);
  } catch (e) {
    console.log("   pay2Mintv1SettlerImpl:       ⚠️  Not available (need to upgrade Factory)");
    isOldVersion = true;
  }

  try {
    currentCashback = await factory.cashbackSettlerImpl();
    console.log("   cashbackSettlerImpl:        ", currentCashback);
  } catch (e) {
    console.log("   cashbackSettlerImpl:         ⚠️  Unable to read (old version?)");
  }

  try {
    currentFeeForwarding = await factory.feeForwardingSettlerImpl();
    console.log("   feeForwardingSettlerImpl:   ", currentFeeForwarding);
  } catch (e) {
    console.log("   feeForwardingSettlerImpl:    ⚠️  Unable to read (old version?)");
  }

  if (isOldVersion) {
    console.log("\n⚠️  WARNING: This Factory appears to be an old version.");
    console.log("   To use Pay2Mintv1Settler, you need to upgrade the Factory first:");
    console.log(`   FACTORY_PROXY=${CFG.FACTORY_PROXY} npm run v1:upgrade:base:settlerFactory`);

    if (CFG.PAY2MINT_V1_IMPL) {
      console.log("\n❌ Cannot set Pay2Mintv1Settler impl on old Factory version.");
      console.log("   Skipping Pay2Mintv1 setting...");
    }
  }

  // 3) Set new implementation addresses
  console.log("\n3️⃣  Setting New Implementation Addresses");

  let setCount = 0;
  const txs = [];

  // Pay2MintSettler
  if (CFG.PAY2MINT_IMPL && CFG.PAY2MINT_IMPL !== currentPay2Mint) {
    console.log("   📝 Setting Pay2MintSettler impl:", CFG.PAY2MINT_IMPL);
    try {
      const tx = await factory.setPay2MintSettlerImpl(CFG.PAY2MINT_IMPL);
      console.log("      TX:", tx.hash);
      await tx.wait();
      console.log("      ✅ Set successfully");
      setCount++;
      txs.push({ name: "Pay2MintSettler", hash: tx.hash });
    } catch (e) {
      console.error("      ❌ Failed:", e.message);
    }
  } else if (CFG.PAY2MINT_IMPL) {
    console.log("   ⏭️  Pay2MintSettler impl unchanged:", CFG.PAY2MINT_IMPL);
  }

  // Pay2Mintv1Settler
  if (CFG.PAY2MINT_V1_IMPL && !isOldVersion) {
    if (CFG.PAY2MINT_V1_IMPL !== currentPay2MintV1) {
      console.log("   📝 Setting Pay2Mintv1Settler impl:", CFG.PAY2MINT_V1_IMPL);
      try {
        const tx = await factory.setPay2Mintv1SettlerImpl(CFG.PAY2MINT_V1_IMPL);
        console.log("      TX:", tx.hash);
        await tx.wait();
        console.log("      ✅ Set successfully");
        setCount++;
        txs.push({ name: "Pay2Mintv1Settler", hash: tx.hash });
      } catch (e) {
        console.error("      ❌ Failed:", e.message);
      }
    } else {
      console.log("   ⏭️  Pay2Mintv1Settler impl unchanged:", CFG.PAY2MINT_V1_IMPL);
    }
  } else if (CFG.PAY2MINT_V1_IMPL && isOldVersion) {
    console.log("   ⏭️  Pay2Mintv1Settler skipped (old Factory version)");
  }

  // CashbackSettler
  if (CFG.CASHBACK_IMPL && CFG.CASHBACK_IMPL !== currentCashback) {
    console.log("   📝 Setting CashbackSettler impl:", CFG.CASHBACK_IMPL);
    try {
      const tx = await factory.setCashbackSettlerImpl(CFG.CASHBACK_IMPL);
      console.log("      TX:", tx.hash);
      await tx.wait();
      console.log("      ✅ Set successfully");
      setCount++;
      txs.push({ name: "CashbackSettler", hash: tx.hash });
    } catch (e) {
      console.error("      ❌ Failed:", e.message);
    }
  } else if (CFG.CASHBACK_IMPL) {
    console.log("   ⏭️  CashbackSettler impl unchanged:", CFG.CASHBACK_IMPL);
  }

  // FeeForwardingSettler
  if (CFG.FEE_FORWARDING_IMPL && CFG.FEE_FORWARDING_IMPL !== currentFeeForwarding) {
    console.log("   📝 Setting FeeForwardingSettler impl:", CFG.FEE_FORWARDING_IMPL);
    try {
      const tx = await factory.setFeeForwardingSettlerImpl(CFG.FEE_FORWARDING_IMPL);
      console.log("      TX:", tx.hash);
      await tx.wait();
      console.log("      ✅ Set successfully");
      setCount++;
      txs.push({ name: "FeeForwardingSettler", hash: tx.hash });
    } catch (e) {
      console.error("      ❌ Failed:", e.message);
    }
  } else if (CFG.FEE_FORWARDING_IMPL) {
    console.log("   ⏭️  FeeForwardingSettler impl unchanged:", CFG.FEE_FORWARDING_IMPL);
  }

  if (setCount === 0) {
    console.log("   ℹ️  No implementations to set");
  }

  // 4) Verify final state
  console.log("\n4️⃣  Final State Verification");

  let finalPay2Mint;
  let finalPay2MintV1;
  let finalCashback;
  let finalFeeForwarding;

  try {
    finalPay2Mint = await factory.pay2MintSettlerImpl();
    console.log("   pay2MintSettlerImpl:        ", finalPay2Mint);
  } catch (e) {
    console.log("   pay2MintSettlerImpl:         ⚠️  Unable to read");
  }

  try {
    finalPay2MintV1 = await factory.pay2Mintv1SettlerImpl();
    console.log("   pay2Mintv1SettlerImpl:      ", finalPay2MintV1);
  } catch (e) {
    console.log("   pay2Mintv1SettlerImpl:       ⚠️  Not available");
  }

  try {
    finalCashback = await factory.cashbackSettlerImpl();
    console.log("   cashbackSettlerImpl:        ", finalCashback);
  } catch (e) {
    console.log("   cashbackSettlerImpl:         ⚠️  Unable to read");
  }

  try {
    finalFeeForwarding = await factory.feeForwardingSettlerImpl();
    console.log("   feeForwardingSettlerImpl:   ", finalFeeForwarding);
  } catch (e) {
    console.log("   feeForwardingSettlerImpl:    ⚠️  Unable to read");
  }

  // Verify settings applied successfully
  let allMatch = true;
  if (CFG.PAY2MINT_IMPL && finalPay2Mint && finalPay2Mint.toLowerCase() !== CFG.PAY2MINT_IMPL.toLowerCase()) {
    console.log("   ❌ Pay2MintSettler mismatch!");
    allMatch = false;
  }
  if (CFG.PAY2MINT_V1_IMPL && finalPay2MintV1 && finalPay2MintV1.toLowerCase() !== CFG.PAY2MINT_V1_IMPL.toLowerCase()) {
    console.log("   ❌ Pay2Mintv1Settler mismatch!");
    allMatch = false;
  }
  if (CFG.CASHBACK_IMPL && finalCashback && finalCashback.toLowerCase() !== CFG.CASHBACK_IMPL.toLowerCase()) {
    console.log("   ❌ CashbackSettler mismatch!");
    allMatch = false;
  }
  if (CFG.FEE_FORWARDING_IMPL && finalFeeForwarding && finalFeeForwarding.toLowerCase() !== CFG.FEE_FORWARDING_IMPL.toLowerCase()) {
    console.log("   ❌ FeeForwardingSettler mismatch!");
    allMatch = false;
  }

  if (allMatch && setCount > 0) {
    console.log("   ✅ All implementations verified");
  }

  // 5) Summary
  console.log("\n📋 Summary:");
  console.log("   Factory Proxy:", CFG.FACTORY_PROXY);
  console.log("   Updated implementations:", setCount);
  if (txs.length > 0) {
    console.log("   Transactions:");
    txs.forEach(({ name, hash }) => {
      console.log(`      ${name}: ${hash}`);
    });
  }

  console.log("\n🎉 Done!");

  // If factory is old version, show upgrade guide
  if (isOldVersion) {
    console.log("\n💡 Next Steps to Enable Pay2Mintv1:");
    console.log("   1. Deploy Pay2Mintv1 implementation:");
    console.log("      npm run v1:deploy:pay2mintv1:impl:base");
    console.log("   ");
    console.log("   2. Upgrade Factory:");
    console.log(`      FACTORY_PROXY=${CFG.FACTORY_PROXY} npm run v1:upgrade:base:settlerFactory`);
    console.log("   ");
    console.log("   3. Set Pay2Mintv1 implementation:");
    console.log(`      FACTORY_PROXY=${CFG.FACTORY_PROXY} PAY2MINT_V1_IMPL=0x<impl_address> npm run v1:set:impls:base`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
