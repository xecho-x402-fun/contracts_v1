// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import {UUPSUpgradeable} from "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import {Ownable2StepUpgradeable} from "@openzeppelin/contracts-upgradeable/access/Ownable2StepUpgradeable.sol";
import {ReentrancyGuardUpgradeable} from "@openzeppelin/contracts-upgradeable/utils/ReentrancyGuardUpgradeable.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {RewardToken} from "../RewardToken.sol";
import {Pay2MintSettlerUpgradeable} from "../settlers/Pay2MintSettlerUpgradeable.sol";
import {Pay2Mintv1SettlerUpgradeable} from "../settlers/Pay2Mintv1SettlerUpgradeable.sol";
import {CashbackSettlerUpgradeable} from "../settlers/CashbackSettlerUpgradeable.sol";
import {FeeForwardingSettlerUpgradeable} from "../settlers/FeeForwardingSettlerUpgradeable.sol";

/// @title xEchoSettlerFactory (UUPS)
/// @notice Factory to create official settlers (UUPS proxies) and companion RewardToken (non‑upgradeable)
contract xEchoSettlerFactoryUpgradeable is Initializable, UUPSUpgradeable, Ownable2StepUpgradeable, ReentrancyGuardUpgradeable {
    address public usdc;                       // USDC address
    address public facilitatorProxy;           // FacilitatorSettlementProxy address
    address public pay2MintSettlerImpl;        // Pay2MintSettler implementation (UUPS impl for ERC1967Proxy)
    address public cashbackSettlerImpl;        // CashbackSettler implementation (UUPS)
    address public feeForwardingSettlerImpl;   // FeeForwardingSettler implementation (UUPS)
    uint256 public defaultFairCap;             // default fairCap (configurable; default 1000)

    // WARNING: append new storage variables at the end to preserve layout
    address public pay2Mintv1SettlerImpl;      // Pay2Mintv1Settler implementation (UUPS)

    event SettlerCreated(address indexed payee, address indexed settler, address indexed rewardToken);
    event ImplUpdated(address newImpl);
    event FacilitatorUpdated(address newProxy);

    error ZeroAddress();
    error SettlerAlreadyExists(address existing);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address usdc_,
        address facilitatorProxy_,
        address pay2MintSettlerImpl_,
        address cashbackSettlerImpl_,
        address feeForwardingSettlerImpl_
    ) external initializer {
        if (usdc_ == address(0) || facilitatorProxy_ == address(0) || pay2MintSettlerImpl_ == address(0)) revert ZeroAddress();
        if (cashbackSettlerImpl_ == address(0) || feeForwardingSettlerImpl_ == address(0)) revert ZeroAddress();
        __Ownable_init(msg.sender);  // use msg.sender as initial owner
        __Ownable2Step_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        usdc = usdc_;
        facilitatorProxy = facilitatorProxy_;
        pay2MintSettlerImpl = pay2MintSettlerImpl_;
        // pay2Mintv1SettlerImpl defaults to address(0); set via setter
        cashbackSettlerImpl = cashbackSettlerImpl_;
        feeForwardingSettlerImpl = feeForwardingSettlerImpl_;
        defaultFairCap = 1000;
    }

    function setPay2MintSettlerImpl(address impl) external onlyOwner {
        if (impl == address(0)) revert ZeroAddress();
        pay2MintSettlerImpl = impl;
        emit ImplUpdated(impl);
    }

    function setPay2Mintv1SettlerImpl(address impl) external onlyOwner {
        if (impl == address(0)) revert ZeroAddress();
        pay2Mintv1SettlerImpl = impl;
        emit ImplUpdated(impl);
    }

    function setCashbackSettlerImpl(address impl) external onlyOwner {
        if (impl == address(0)) revert ZeroAddress();
        cashbackSettlerImpl = impl;
        emit ImplUpdated(impl);
    }

    function setFeeForwardingSettlerImpl(address impl) external onlyOwner {
        if (impl == address(0)) revert ZeroAddress();
        feeForwardingSettlerImpl = impl;
        emit ImplUpdated(impl);
    }

    function setFacilitatorProxy(address proxy) external onlyOwner {
        if (proxy == address(0)) revert ZeroAddress();
        facilitatorProxy = proxy;
        emit FacilitatorUpdated(proxy);
    }

    struct CreateParams {
        string  name;     // token name
        string  symbol;   // token symbol
        address payee;    // merchant/payee/owner
    }

    function createPay2MintSettler(CreateParams calldata p) external nonReentrant returns (address settler, address rewardToken) {
        if (p.payee == address(0)) revert ZeroAddress();

        // 1) Deploy RewardToken, owner = factory (transferred to Settler later)
        RewardToken token = new RewardToken(p.name, p.symbol, address(this));

        // 2) Build init data and deploy UUPS proxy (ERC1967Proxy)
        bytes memory initData = abi.encodeWithSelector(
            Pay2MintSettlerUpgradeable.initialize.selector,
            facilitatorProxy,
            p.payee,
            usdc,
            address(token)
        );

        ERC1967Proxy proxy = new ERC1967Proxy(pay2MintSettlerImpl, initData);
        settler = address(proxy);

        // 3) Set settler address and transfer token ownership to Settler (which will mint later)
        token.setSettler(settler);
        token.transferOwnership(settler);
        rewardToken = address(token);

        emit SettlerCreated(p.payee, settler, rewardToken);
    }

    struct CreateSimpleParams {
        address payee;    // merchant/payee/owner
    }

    function createCashbackSettler(CreateSimpleParams calldata p) external nonReentrant returns (address settler) {
        if (p.payee == address(0)) revert ZeroAddress();
        if (cashbackSettlerImpl == address(0)) revert ZeroAddress();

        // Build init data and deploy UUPS proxy (ERC1967Proxy)
        bytes memory initData = abi.encodeWithSelector(
            CashbackSettlerUpgradeable.initialize.selector,
            facilitatorProxy,
            p.payee,
            usdc
        );

        ERC1967Proxy proxy = new ERC1967Proxy(cashbackSettlerImpl, initData);
        settler = address(proxy);

        emit SettlerCreated(p.payee, settler, address(0));
    }

    function createFeeForwardingSettler(CreateSimpleParams calldata p) external nonReentrant returns (address settler) {
        if (p.payee == address(0)) revert ZeroAddress();
        if (feeForwardingSettlerImpl == address(0)) revert ZeroAddress();

        // Build init data and deploy UUPS proxy (ERC1967Proxy)
        bytes memory initData = abi.encodeWithSelector(
            FeeForwardingSettlerUpgradeable.initialize.selector,
            facilitatorProxy,
            p.payee,
            usdc
        );

        ERC1967Proxy proxy = new ERC1967Proxy(feeForwardingSettlerImpl, initData);
        settler = address(proxy);

        emit SettlerCreated(p.payee, settler, address(0));
    }

    struct CreatePay2Mintv1Params {
        string  name;          // token name
        string  symbol;        // token symbol
        address payee;         // merchant/payee/owner
        uint256 fairUsdcCap;   // USDC cap for Mint phase (6 decimals)
    }

    function createPay2Mintv1Settler(CreatePay2Mintv1Params calldata p) external nonReentrant returns (address settler, address rewardToken) {
        if (p.payee == address(0)) revert ZeroAddress();
        if (pay2Mintv1SettlerImpl == address(0)) revert ZeroAddress();
        require(p.fairUsdcCap > 0, "invalid fairUsdcCap");

        // 1) Deploy RewardToken, owner = factory (transferred to Settler later)
        RewardToken token = new RewardToken(p.name, p.symbol, address(this));

        // 2) Build init data and deploy UUPS proxy (ERC1967Proxy)
        bytes memory initData = abi.encodeWithSelector(
            Pay2Mintv1SettlerUpgradeable.initialize.selector,
            facilitatorProxy,
            p.payee,
            usdc,
            address(token),
            p.fairUsdcCap
        );

        ERC1967Proxy proxy = new ERC1967Proxy(pay2Mintv1SettlerImpl, initData);
        settler = address(proxy);

        // 3) Set settler address and transfer token ownership to Settler (which will mint later)
        token.setSettler(settler);
        token.transferOwnership(settler);
        rewardToken = address(token);

        emit SettlerCreated(p.payee, settler, rewardToken);
    }

    function _authorizeUpgrade(address) internal override onlyOwner {}

    // Storage gap for upgrades
    uint256[50] private __gap;
}
