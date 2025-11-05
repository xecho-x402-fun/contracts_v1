// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title MockUSDC3009
/// @notice Minimal USDC-like token supporting transferWithAuthorization (EIP-3009 signature ignored)
///         for local Hardhat testing. Tracks authorizationState and performs direct balance move.
contract MockUSDC3009 is ERC20, Ownable {
    mapping(address => mapping(bytes32 => bool)) public authorizationState;

    constructor() ERC20("Mock USDC", "USDC") Ownable(msg.sender) {}

    function decimals() public pure override returns (uint8) { return 6; }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 /*v*/,
        bytes32 /*r*/,
        bytes32 /*s*/
    ) external {
        require(!authorizationState[from][nonce], "used");
        require(block.timestamp >= validAfter, "too early");
        require(block.timestamp <= validBefore, "expired");
        authorizationState[from][nonce] = true;
        _transfer(from, to, value);
    }

    // legacy-style overload (bytes signature), signature ignored in mock
    function transferWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata /*signature*/
    ) external {
        require(!authorizationState[from][nonce], "used");
        require(block.timestamp >= validAfter, "too early");
        require(block.timestamp <= validBefore, "expired");
        authorizationState[from][nonce] = true;
        _transfer(from, to, value);
    }
}
