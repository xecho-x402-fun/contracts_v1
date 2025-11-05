// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {ISettler} from "../interfaces/ISettler.sol";
import {RewardToken} from "../RewardToken.sol";
import {AbstractSettlerUpgradeable} from "./AbstractSettlerUpgradeable.sol";

interface INonfungiblePositionManager {
    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    function createAndInitializePoolIfNecessary(
        address token0,
        address token1,
        uint24 fee,
        uint160 sqrtPriceX96
    ) external payable returns (address pool);

    function mint(MintParams calldata params)
        external
        payable
        returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1);
}

interface IEIP3009_USDC_RX {
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external;
}

/// @title Pay2Mintv1Settler (UUPS)
/// @notice xEcho ISettler v1 implementation:
///  - Mint phase (until 20,000 USDC accumulated): distribute 70% token pool pro‑rata to payments;
///    split USDC 50% to owner and 50% retained in the contract
///  - Launch phase (after hitting 20,000 USDC): create Uniswap V3 pool using 10,000 USDC + 20% tokens
///  - Earn phase (after launch): forward USDC to owner, payer receives micro rewards
contract Pay2Mintv1SettlerUpgradeable is Initializable, AbstractSettlerUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    // Basis points and distribution
    uint16 public constant BPS = 10_000;
    uint16 public constant FAIR_BPS = 7000;  // 70% → fair
    uint16 public constant LP_BPS   = 2000;  // 20% → LP
    uint16 public constant MICRO_BPS= 1000;  // 10% → micro

    // Tokens
    IERC20  public usdc;             // USDC (6 decimals)
    RewardToken public token;        // Reward token (owner = this contract)

    // Fair launch parameters - v1
    uint256 public fairUsdcCap;              // max USDC to accumulate during Mint phase (e.g. 20,000e6)
    uint256 public fairUsdcAccumulated;      // USDC accumulated so far
    uint256 public lpUsdcAmount;             // fixed USDC amount to use for LP (e.g. 10,000e6)
    bool    public fairFinalized;            // whether fair launch is finalized
    uint256 public fairMintTokenPool;        // token pool for Mint phase (70%)
    uint256 public microUnit;                // micro reward per payment (18 decimals)
    uint256 public supplyCap;                // token supply cap
    uint256 public totalMinted;              // total minted
    uint256 public microDistributed;         // micro rewards distributed so far

    // Track each user's contribution during Mint phase
    mapping(address => uint256) public userFairContribution;  // payer => USDC amount

    // LP parameters (Uniswap V3)
    uint24 constant V3_FEE = 100;          // 0.01%
    int24  constant V3_TICK_LOWER = -887270;
    int24  constant V3_TICK_UPPER =  887270;

    struct LpConfigV3 {
        address positionManager;   // INonfungiblePositionManager
        uint256 deadlineWindow;    // deadline window (seconds)
        bool    autoFinalize;      // auto finalize when reaching cap
        bool    sendLpToOwner;     // NFT recipient: true owner(), false this contract
    }
    LpConfigV3 public v3;

    event SettlementProcessed(address indexed payer, uint256 amount, bytes32 nonce, uint256 accumulated, uint8 phase);
    event FairFinalized(uint256 rwdUsed, uint256 usdcUsed);
    event MicroUnitUpdated(uint256 microUnit);

    error CapExceeded();
    error InvalidSupplyCap(uint256 supplyCap, uint256 minRequired);
    error InvalidSqrtPrice(uint160 sqrtPriceX96);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address facilitatorProxy_,
        address initialOwner_,
        address usdc_,
        address token_,
        uint256 fairUsdcCap_
    ) external initializer {
        if (facilitatorProxy_ == address(0) || initialOwner_ == address(0) || usdc_ == address(0) || token_ == address(0)) revert ZeroAddress();
        require(fairUsdcCap_ > 0, "invalid fairUsdcCap");

        __UUPSUpgradeable_init();
        __AbstractSettler_init(facilitatorProxy_, initialOwner_);

        usdc = IERC20(usdc_);
        token = RewardToken(token_);

        // v1 parameters: fairUsdcCap configurable; lpUsdcAmount auto set to 50% of cap
        fairUsdcCap = fairUsdcCap_;
        lpUsdcAmount = fairUsdcCap_ / 2;     // 50% for LP
        supplyCap = 1_000_000_000 * (10 ** 18);  // fixed 1B tokens
        fairMintTokenPool = (supplyCap * FAIR_BPS) / BPS;  // 70%
        microUnit = 100e18;                  // fixed 100 tokens
        microDistributed = 0;
        fairUsdcAccumulated = 0;

        // Default V3 config
        v3 = LpConfigV3({
            positionManager: address(0x03a520b32C04BF3bEEf7BEb72E919cf822Ed34f1),
            deadlineWindow: 900,
            autoFinalize: true,
            sendLpToOwner: true
        });
    }

    // Entry point is defined in base; implement internal logic here
    function _settlementCallback(address payer, uint256 amount, bytes32 nonce) internal override {
        if (!fairFinalized) {
            // === Mint phase ===

            // 1. Determine how much of this payment can be used
            uint256 remainingCap = fairUsdcCap - fairUsdcAccumulated;
            uint256 usedAmount = amount > remainingCap ? remainingCap : amount;

            // 2. Pro‑rata token distribution: tokenAmount = fairMintTokenPool × usedAmount / fairUsdcCap
            uint256 tokenAmount = (fairMintTokenPool * usedAmount) / fairUsdcCap;
            if (tokenAmount > 0) {
                _mintTo(payer, tokenAmount);
            }

            // 3. USDC split: 50% to owner (merchant), 50% retained for LP
            uint256 payeeShare = usedAmount / 2;
            uint256 poolShare = usedAmount - payeeShare;

            if (payeeShare > 0) {
                usdc.safeTransfer(owner(), payeeShare);
            }
            // poolShare remains in the contract

            // 4. Update state
            fairUsdcAccumulated += usedAmount;
            userFairContribution[payer] += usedAmount;

            // 5. If cap reached, finalize
            uint8 phase = 1; // Mint
            if (fairUsdcAccumulated >= fairUsdcCap && v3.autoFinalize) {
                _finalizeFairMintInternal();
                phase = 2; // Launch
            }

            emit SettlementProcessed(payer, amount, nonce, fairUsdcAccumulated, phase);

            // 6. If there is an excess over cap, process it in Earn phase
            uint256 excessAmount = amount - usedAmount;
            if (excessAmount > 0 && fairFinalized) {
                _earnPhaseProcessing(payer, excessAmount, nonce);
            }

        } else {
            // === Earn phase ===
            _earnPhaseProcessing(payer, amount, nonce);
        }
    }

    function _earnPhaseProcessing(address payer, uint256 amount, bytes32 nonce) internal {
        // Earn phase: forward USDC to owner and mint micro reward
        if (amount > 0) {
            usdc.safeTransfer(owner(), amount);
        }

        // Distribute micro pool until exhausted
        uint256 microPool = (supplyCap * MICRO_BPS) / BPS;
        if (microDistributed < microPool && microUnit > 0) {
            uint256 remaining = microPool - microDistributed;
            uint256 amt = microUnit > remaining ? remaining : microUnit;
            microDistributed += amt;
            _mintTo(payer, amt);
        }

        emit SettlementProcessed(payer, amount, nonce, fairUsdcAccumulated, 3);
    }

    // New: pull funds via receiveWithAuthorization from Settler, then run logic
    function settlementWithAuthorizationVRS(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external onlyFacilitator nonReentrant whenNotPaused {
        IEIP3009_USDC_RX(address(usdc)).receiveWithAuthorization(
            payer,
            address(this),
            amount,
            validAfter,
            validBefore,
            nonce,
            v,
            r,
            s
        );
        _settlementCallback(payer, amount, nonce);
    }

    function settlementWithAuthorizationBytes(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external onlyFacilitator nonReentrant whenNotPaused {
        IEIP3009_USDC_RX(address(usdc)).receiveWithAuthorization(
            payer,
            address(this),
            amount,
            validAfter,
            validBefore,
            nonce,
            signature
        );
        _settlementCallback(payer, amount, nonce);
    }

    // Admin
    function setMicroUnit(uint256 micro_) external onlyOwner {
        microUnit = micro_;
        emit MicroUnitUpdated(micro_);
    }
    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    function setLpConfigV3(
        address positionManager,
        uint256 deadlineWindow,
        bool autoFinalize,
        bool sendLpToOwner
    ) external onlyOwner {
        require(positionManager != address(0), "pm unset");
        v3 = LpConfigV3({
            positionManager: positionManager,
            deadlineWindow: deadlineWindow,
            autoFinalize: autoFinalize,
            sendLpToOwner: sendLpToOwner
        });
    }

    // Internal mint with cap guard
    function _mintTo(address to, uint256 amount) internal {
        if (amount == 0) return;
        if (supplyCap != 0 && totalMinted + amount > supplyCap) revert CapExceeded();
        totalMinted += amount;
        token.mint(to, amount);
    }

    function _finalizeFairMintInternal() internal {
        require(!fairFinalized, "already");
        require(fairUsdcAccumulated >= fairUsdcCap, "not full");

        LpConfigV3 memory cfg = v3;
        require(cfg.positionManager != address(0), "pm unset");

        // 1) Mint 20% of supply for LP
        uint256 desiredRwd = (supplyCap * LP_BPS) / BPS;
        _mintTo(address(this), desiredRwd);

        // 2) Use fixed lpUsdcAmount (e.g., 10,000 USDC) instead of entire balance
        uint256 currentBalance = usdc.balanceOf(address(this));
        require(currentBalance >= lpUsdcAmount, "insufficient usdc for LP");
        uint256 desiredUsdc = lpUsdcAmount;

        (address token0, address token1, uint256 amount0Desired, uint256 amount1Desired) = _sortTokensAndAmounts(
            address(usdc),
            address(token),
            desiredUsdc,
            desiredRwd
        );

        uint160 sqrtPriceX96 = _encodeSqrtRatioX96(amount1Desired, amount0Desired);

        // Enable transfers so PM can pull tokens
        token.enableTransfers();

        INonfungiblePositionManager pm = INonfungiblePositionManager(cfg.positionManager);
        pm.createAndInitializePoolIfNecessary(token0, token1, V3_FEE, sqrtPriceX96);

        // Approve MAX
        IERC20(token0).approve(address(pm), type(uint256).max);
        IERC20(token1).approve(address(pm), type(uint256).max);

        address lpTo = cfg.sendLpToOwner ? owner() : address(this);
        uint256 deadline = block.timestamp + cfg.deadlineWindow;

        INonfungiblePositionManager.MintParams memory p = INonfungiblePositionManager.MintParams({
            token0: token0,
            token1: token1,
            fee: V3_FEE,
            tickLower: V3_TICK_LOWER,
            tickUpper: V3_TICK_UPPER,
            amount0Desired: amount0Desired,
            amount1Desired: amount1Desired,
            amount0Min: 0,
            amount1Min: 0,
            recipient: lpTo,
            deadline: deadline
        });

        (,, uint256 used0, uint256 used1) = pm.mint(p);
        (uint256 usedUsdc, uint256 usedRwd) = address(usdc) < address(token) ? (used0, used1) : (used1, used0);

        fairFinalized = true;
        emit FairFinalized(usedRwd, usedUsdc);
    }

    // Helpers from previous version
    function _sortTokensAndAmounts(
        address tokenA,
        address tokenB,
        uint256 amountA,
        uint256 amountB
    ) internal pure returns (
        address token0,
        address token1,
        uint256 amount0,
        uint256 amount1
    ) {
        if (tokenA < tokenB) {
            token0 = tokenA;
            token1 = tokenB;
            amount0 = amountA;
            amount1 = amountB;
        } else {
            token0 = tokenB;
            token1 = tokenA;
            amount0 = amountB;
            amount1 = amountA;
        }
    }

    function _encodeSqrtRatioX96(uint256 amount1, uint256 amount0) internal pure returns (uint160) {
        require(amount0 > 0 && amount1 > 0, "bad ratio");
        uint256 scaledAmount1 = amount1;
        uint256 scaledAmount0 = amount0;
        while (scaledAmount1 > type(uint112).max || scaledAmount0 > type(uint112).max) {
            scaledAmount1 = scaledAmount1 >> 1;
            scaledAmount0 = scaledAmount0 >> 1;
        }
        uint256 ratioX128 = (scaledAmount1 << 128) / scaledAmount0;
        uint256 sqrtRatioX64 = _sqrt(ratioX128);
        return uint160(sqrtRatioX64 << 32);
    }

    function _sqrt(uint256 y) internal pure returns (uint256 z) {
        if (y == 0) return 0;
        if (y <= 3) return 1;
        z = y;
        uint256 x = y / 2 + 1;
        while (x < z) {
            z = x;
            x = (y / x + x) / 2;
        }
    }

    // ERC165
    function supportsInterface(bytes4 interfaceId) public view override(AbstractSettlerUpgradeable) returns (bool) {
        return interfaceId == type(ISettler).interfaceId || super.supportsInterface(interfaceId);
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    // Events
    event LPAdditionFailed(string reason);

    // Storage gap for upgrades
    uint256[50] private __gap;
}
