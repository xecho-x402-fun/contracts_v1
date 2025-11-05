// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {AbstractSettlerUpgradeable} from "./AbstractSettlerUpgradeable.sol";

/// @title FeeForwardingSettlerUpgradeable
/// @notice For each payment, skim a 0.01% fee to `feeRecipient` (defaults to
///         the facilitator proxy) and forward the remainder to the owner().
contract FeeForwardingSettlerUpgradeable is Initializable, AbstractSettlerUpgradeable, UUPSUpgradeable {
    using SafeERC20 for IERC20;

    IERC20 public usdc;
    address public feeRecipient;
    uint256 public feeBps; // default 1 = 0.01%
    uint256 public paymentsCount;

    event FeePaid(address indexed recipient, uint256 amount);
    event Forwarded(address indexed to, uint256 amount);
    event FeeParamsUpdated(address recipient, uint256 bps);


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

        feeRecipient = facilitatorProxy_; // defaults to facilitator
        feeBps = 1; // 0.01%
    }

    function _settlementCallback(address /*payer*/, uint256 amount, bytes32 /*nonce*/ ) internal override {
        uint256 fee = (amount * feeBps) / 10_000;
        if (fee > 0) {
            usdc.safeTransfer(feeRecipient, fee);
            emit FeePaid(feeRecipient, fee);
        }
        uint256 toOwner = amount - fee;
        if (toOwner > 0) {
            usdc.safeTransfer(owner(), toOwner);
            emit Forwarded(owner(), toOwner);
        }
        paymentsCount += 1;
    }

    function setFeeParams(address recipient, uint256 bps) external onlyOwner {
        if (recipient == address(0)) revert ZeroAddress();
        require(bps <= 10_000, "bps>100%");
        feeRecipient = recipient;
        feeBps = bps;
        emit FeeParamsUpdated(recipient, bps);
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    uint256[50] private __gap;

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
