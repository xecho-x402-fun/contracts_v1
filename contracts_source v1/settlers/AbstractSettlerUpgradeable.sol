// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol";
import {ERC165Upgradeable} from "@openzeppelin/contracts-upgradeable/utils/introspection/ERC165Upgradeable.sol";
import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import {ISettler} from "../interfaces/ISettler.sol";

/// @title AbstractSettlerUpgradeable
/// @notice Upgradeable base implementation of ISettler providing access control,
///         settlement callback entrypoint, pausability, and common utilities.
abstract contract AbstractSettlerUpgradeable is Initializable, Ownable2StepUpgradeable, ReentrancyGuardUpgradeable, PausableUpgradeable, ERC165Upgradeable, ISettler {
    using SafeERC20 for IERC20;

    // Settlement forwarder that is allowed to call settlementCallback
    address public facilitatorProxy;

    error NotFacilitator();
    error ZeroAddress();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function __AbstractSettler_init(address facilitatorProxy_, address initialOwner_) internal onlyInitializing {
        if (facilitatorProxy_ == address(0) || initialOwner_ == address(0)) revert ZeroAddress();
        __Ownable2Step_init();
        __ReentrancyGuard_init();
        __Pausable_init();
        __ERC165_init();
        _transferOwnership(initialOwner_);
        facilitatorProxy = facilitatorProxy_;
    }

    modifier onlyFacilitator() {
        if (msg.sender != facilitatorProxy) revert NotFacilitator();
        _;
    }

    /// @inheritdoc ISettler
    function settlementCallback(address payer, uint256 amount, bytes32 nonce)
        external
        onlyFacilitator
        nonReentrant
        whenNotPaused
    {
        _settlementCallback(payer, amount, nonce);
    }

    /// @notice Withdraw funds that arrived without settlement (owner only)
    function payoutUnsettledFunds(address token, uint256 amount) external virtual override onlyOwner nonReentrant returns (bool ok) {
        IERC20(token).safeTransfer(owner(), amount);
        return true;
    }

    /// @notice Update settlement forwarder (owner only)
    function setFacilitatorProxy(address proxy_) external onlyOwner {
        if (proxy_ == address(0)) revert ZeroAddress();
        facilitatorProxy = proxy_;
    }

    /// @dev Internal settlement logic implemented by concrete settlers
    function _settlementCallback(address payer, uint256 amount, bytes32 nonce) internal virtual;

    /// @inheritdoc ERC165Upgradeable
    function supportsInterface(bytes4 interfaceId) public view virtual override(ERC165Upgradeable, IERC165) returns (bool) {
        return interfaceId == type(ISettler).interfaceId || super.supportsInterface(interfaceId);
    }

    // storage gap for extensibility
    uint256[50] private __gap;
}
