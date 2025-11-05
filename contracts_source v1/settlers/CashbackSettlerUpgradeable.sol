// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {AbstractSettlerUpgradeable} from "./AbstractSettlerUpgradeable.sol";

/// @title CashbackSettlerUpgradeable
/// @notice Cashback: for the first 100 payments, return 10% to the payer;
///         forward the remainder to the owner().
contract CashbackSettlerUpgradeable is Initializable, AbstractSettlerUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    IERC20 public usdc;

    uint256 public cashbackBps; // basis points, default 1000 = 10%
    uint256 public cashbackCap; // number of payments eligible, default 100
    uint256 public paymentsCount;

    event CashbackPaid(address indexed payer, uint256 amount);
    event Forwarded(address indexed to, uint256 amount);
    event CashbackParamsUpdated(uint256 bps, uint256 cap);


    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address facilitatorProxy_, address initialOwner_, address usdc_)
        external
        initializer
    {
        if (facilitatorProxy_ == address(0) || initialOwner_ == address(0) || usdc_ == address(0)) revert ZeroAddress();
        __UUPSUpgradeable_init();
        __AbstractSettler_init(facilitatorProxy_, initialOwner_);
        usdc = IERC20(usdc_);

        cashbackBps = 1000; // 10%
        cashbackCap = 100;  // first 100 payments
    }

    function _settlementCallback(address payer, uint256 amount, bytes32 /*nonce*/ ) internal override {
        uint256 cb = 0;
        if (paymentsCount < cashbackCap) {
            cb = (amount * cashbackBps) / 10_000;
            if (cb > 0) usdc.safeTransfer(payer, cb);
            emit CashbackPaid(payer, cb);
        }
        uint256 toOwner = amount - cb;
        if (toOwner > 0) {
            usdc.safeTransfer(owner(), toOwner);
            emit Forwarded(owner(), toOwner);
        }
        paymentsCount += 1;
    }

    function setCashbackParams(uint256 bps, uint256 cap) external onlyOwner {
        require(bps <= 10_000, "bps>100%");
        cashbackBps = bps;
        cashbackCap = cap;
        emit CashbackParamsUpdated(bps, cap);
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    uint256[50] private __gap;

    // Implement ISettler auth-pull to satisfy interface (delegate to no-op or revert by default)
    function settlementWithAuthorizationVRS(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external override onlyFacilitator whenNotPaused nonReentrant {
        revert("Not supported");
    }

    function settlementWithAuthorizationBytes(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external override onlyFacilitator whenNotPaused nonReentrant {
        revert("Not supported");
    }
}
