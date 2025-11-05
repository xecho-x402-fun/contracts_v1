const hre = require("hardhat");

async function main() {
  const USDC = process.env.USDC_ADDRESS || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const TO = process.env.TO || (process.env.SETTLER_ADDRESS || "0x0000000000000000000000000000000000000000");
  const AMOUNT = hre.ethers.parseUnits(process.env.AMOUNT || "0.001", 6);

  const [signer] = await hre.ethers.getSigners();
  const from = await signer.getAddress();
  const net = await hre.ethers.provider.getNetwork();

  const usdcAbi = [
    "function name() view returns (string)",
    "function version() view returns (string)",
    "function DOMAIN_SEPARATOR() view returns (bytes32)",
    "function TRANSFER_WITH_AUTHORIZATION_TYPEHASH() view returns (bytes32)",
    "function RECEIVE_WITH_AUTHORIZATION_TYPEHASH() view returns (bytes32)",
    "function authorizationState(address,bytes32) view returns (bool)",
  ];
  const usdc = new hre.ethers.Contract(USDC, usdcAbi, signer);

  const name = await usdc.name();
  const version = await usdc.version();
  const onchainDS = await usdc.DOMAIN_SEPARATOR();
  const onchainTxType = await usdc.TRANSFER_WITH_AUTHORIZATION_TYPEHASH().catch(() => null);
  const onchainRxType = await usdc.RECEIVE_WITH_AUTHORIZATION_TYPEHASH().catch(() => null);

  const domain = { name, version, chainId: Number(net.chainId), verifyingContract: USDC };
  const DOMAIN_TYPEHASH = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"));
  const dsComputed = hre.ethers.keccak256(hre.ethers.AbiCoder.defaultAbiCoder().encode([
    "bytes32","bytes32","bytes32","uint256","address"
  ], [DOMAIN_TYPEHASH, hre.ethers.keccak256(hre.ethers.toUtf8Bytes(name)), hre.ethers.keccak256(hre.ethers.toUtf8Bytes(version)), domain.chainId, USDC]));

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

  const validAfter = 0;
  const validBefore = Math.floor(Date.now() / 1000) + Number(process.env.VALID_SECS || 3600);
  const nonce = hre.ethers.hexlify(hre.ethers.randomBytes(32));
  const message = { from, to: TO, value: AMOUNT, validAfter, validBefore, nonce };

  const msgTypehash = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"));
  const dataHash = hre.ethers.keccak256(hre.ethers.AbiCoder.defaultAbiCoder().encode([
    "bytes32","address","address","uint256","uint256","uint256","bytes32"
  ], [msgTypehash, message.from, message.to, message.value, message.validAfter, message.validBefore, message.nonce]));

  const digest = hre.ethers.keccak256(hre.ethers.concat([
    "0x1901",
    onchainDS,
    dataHash
  ]));

  const signature = await signer.signTypedData(domain, types, message);
  const sig = hre.ethers.Signature.from(signature);
  const recovered = hre.ethers.recoverAddress(digest, signature);

  console.log("Domain name/version:", name, version);
  console.log("Onchain  DOMAIN_SEPARATOR:", onchainDS);
  console.log("Computed DOMAIN_SEPARATOR:", dsComputed, "match:", onchainDS === dsComputed);
  console.log("Onchain  TRANSFER TYPEHASH:", onchainTxType);
  console.log("Local    TRANSFER TYPEHASH:", msgTypehash, onchainTxType ? `match: ${onchainTxType === msgTypehash}` : "(not exposed)" );
  console.log("DataHash:", dataHash);
  console.log("Digest  :", digest);
  console.log("Recovered:", recovered, "== from:", recovered.toLowerCase() === from.toLowerCase());
  console.log("Signature (r,s,v)", sig.r, sig.s, sig.v);
}

main().catch((e)=>{console.error(e); process.exit(1);});

