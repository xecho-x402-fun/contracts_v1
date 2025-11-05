// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title RewardToken (non-upgradeable)
/// @notice ERC20 with transfer restrictions during fair phase. Owner is the Settler once created.
contract RewardToken is ERC20, Ownable {
    bool public transfersEnabled;
    address public settler;

    error TransfersDisabled();
    error ZeroAddress();

    constructor(string memory name_, string memory symbol_, address initialOwner)
        ERC20(name_, symbol_)
        Ownable(initialOwner)
    {}

    function setSettler(address settler_) external onlyOwner {
        if (settler_ == address(0)) revert ZeroAddress();
        settler = settler_;
    }

    function enableTransfers() external onlyOwner {
        transfersEnabled = true;
    }

    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (!transfersEnabled) {
            // allow mint (from == 0) and distributions from settler only
            if (!(from == address(0) || from == settler)) {
                revert TransfersDisabled();
            }
        }
        super._update(from, to, value);
    }
}
