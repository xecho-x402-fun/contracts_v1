// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {ERC165Checker} from "@openzeppelin/contracts/utils/introspection/ERC165Checker.sol";

import {IEIP3009_USDC, IEIP3009_USDC_BYTES} from "./interfaces/IEIP3009.sol";
import {ISettler} from "./interfaces/ISettler.sol";

/// @title FacilitatorSettlementProxy (UUPS)
/// @notice Lightweight forwarder that executes USDC ERC3009 transfers and, if recipient
///         supports ISettler, atomically calls settlementCallback
contract FacilitatorSettlementProxyUpgradeable is Initializable, UUPSUpgradeable, Ownable2StepUpgradeable, ReentrancyGuardUpgradeable {
    IEIP3009_USDC public usdc;

    event Forwarded(address indexed from, address indexed to, uint256 value, bytes32 nonce);
    event SettlementCallbackInvoked(address indexed settler, address indexed payer, uint256 value, bytes32 nonce);

    error ZeroAddress();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(address usdc_) external initializer {
        if (usdc_ == address(0)) revert ZeroAddress();
        __Ownable2Step_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        usdc = IEIP3009_USDC(usdc_);
    }

    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external nonReentrant {
        // Directly forward to USDC (v,r,s form)
        usdc.transferWithAuthorization(from, to, value, validAfter, validBefore, nonce, v, r, s);

        // If recipient is a settler, trigger atomic callback
        if (ERC165Checker.supportsInterface(to, type(ISettler).interfaceId)) {
            ISettler(to).settlementCallback(from, value, nonce);
            emit SettlementCallbackInvoked(to, from, value, nonce);
        }
        emit Forwarded(from, to, value, nonce);
    }

    // Overload to support legacy bytes signature style (if USDC supports it)
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external nonReentrant {
        // Forward to USDC using bytes signature overload (if supported by USDC)
        IEIP3009_USDC_BYTES(address(usdc)).transferWithAuthorization(
            from,
            to,
            value,
            validAfter,
            validBefore,
            nonce,
            signature
        );

        // If recipient is a settler, trigger atomic callback
        if (ERC165Checker.supportsInterface(to, type(ISettler).interfaceId)) {
            ISettler(to).settlementCallback(from, value, nonce);
            emit SettlementCallbackInvoked(to, from, value, nonce);
        }
        emit Forwarded(from, to, value, nonce);
    }

    function _authorizeUpgrade(address newImplementation) internal override onlyOwner {}

    // Storage gap for upgrades
    uint256[50] private __gap;
}
