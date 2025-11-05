// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC165} from "@openzeppelin/contracts/utils/introspection/IERC165.sol";

/// @title ISettler
/// @notice Minimal programmable settlement interface for payees
///         Called atomically after ERC3009 settlement by the FacilitatorSettlementProxy
interface ISettler is IERC165 {
    /// @notice Settlement callback executed atomically after USDC transfer
    /// @param payer   The original USDC payer
    /// @param amount  The USDC amount (6 decimals) received by this settler
    /// @param nonce   The ERC3009 authorization nonce used for this payment
    function settlementCallback(address payer, uint256 amount, bytes32 nonce) external;

    /// @notice Withdraw funds that arrived bypassing the Facilitator (no callback executed)
    /// @dev First version: onlyOwner in reference implementations; third parties can customize
    /// @param token   ERC20 token address to withdraw
    /// @param amount  Amount to withdraw
    /// @return ok     True when transfer succeeds
    function payoutUnsettledFunds(address token, uint256 amount) external returns (bool ok);

    /// @notice Pull funds via EIP-3009 receiveWithAuthorization (VRS), then execute settlement
    function settlementWithAuthorizationVRS(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    /// @notice Pull funds via EIP-3009 receiveWithAuthorization (bytes RSV), then execute settlement
    function settlementWithAuthorizationBytes(
        address payer,
        uint256 amount,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external;
}
