// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/// @notice Public, address-based single-choice ballots. No anonymity claim.
/// Published rules and per-election eligibility are immutable. No upgrade or vote-reset path.
contract CampusVoting {
    string public constant VERSION = "chainvote/1";
    uint256 public constant MAX_OPTIONS = 20;
    uint256 public constant MAX_BATCH = 150;
    address public immutable admin;
    uint256 public immutable deploymentBlock;
    mapping(address => bool) public organizers;
    uint256 public electionCount;

    enum Phase { Draft, Scheduled, Active, Ended }
    struct Election {
        address organizer;
        string title;
        string description;
        bytes32 descriptionHash;
        uint64 startsAt;
        uint64 endsAt;
        bool published;
        uint256 eligibleCount;
        uint256 totalVotes;
    }
    mapping(uint256 => Election) private elections;
    mapping(uint256 => string[]) private optionNames;
    mapping(uint256 => mapping(uint256 => uint256)) private tallies;
    mapping(uint256 => mapping(address => bool)) public eligible;
    mapping(uint256 => mapping(address => bool)) public hasVoted;
    mapping(uint256 => mapping(address => uint256)) private choices;

    event OrganizerChanged(address indexed account, bool allowed);
    event ElectionCreated(uint256 indexed electionId, address indexed organizer, string title);
    event EligibilityChanged(uint256 indexed electionId, address indexed voter, bool allowed);
    event ElectionPublished(uint256 indexed electionId, uint64 startsAt, uint64 endsAt, bytes32 descriptionHash);
    event VoteCast(uint256 indexed electionId, address indexed voter, uint256 indexed optionId, uint256 timestamp);

    constructor() {
        admin = msg.sender;
        deploymentBlock = block.number;
        organizers[msg.sender] = true;
        emit OrganizerChanged(msg.sender, true);
    }
    modifier exists(uint256 id) { require(id > 0 && id <= electionCount, "UnknownElection"); _; }
    modifier onlyCreator(uint256 id) { require(msg.sender == elections[id].organizer, "NotCreator"); _; }

    function setOrganizer(address account, bool allowed) external {
        require(msg.sender == admin, "NotAdmin");
        require(account != address(0), "ZeroAddress");
        require(account != admin || allowed, "AdminRequired");
        organizers[account] = allowed;
        emit OrganizerChanged(account, allowed);
    }

    function createElection(string calldata title, string calldata description, string[] calldata options,
        uint64 startsAt, uint64 endsAt) external returns (uint256 id) {
        require(organizers[msg.sender], "NotOrganizer");
        require(bytes(title).length > 0 && bytes(title).length <= 240, "InvalidTitle");
        require(options.length >= 2 && options.length <= MAX_OPTIONS, "InvalidOptions");
        require(startsAt > block.timestamp && endsAt > startsAt, "InvalidTime");
        require(bytes(description).length > 0 && bytes(description).length <= 2400, "InvalidDescription");
        id = ++electionCount;
        elections[id] = Election(msg.sender, title, description, keccak256(bytes(description)), startsAt, endsAt, false, 0, 0);
        for (uint256 i; i < options.length; ++i) {
            require(bytes(options[i]).length > 0 && bytes(options[i]).length <= 120, "InvalidOptionName");
            for (uint256 j; j < i; ++j) require(keccak256(bytes(options[i])) != keccak256(bytes(options[j])), "DuplicateOption");
            optionNames[id].push(options[i]);
        }
        emit ElectionCreated(id, msg.sender, title);
    }

    function setEligibility(uint256 id, address[] calldata voters, bool allowed) external exists(id) onlyCreator(id) {
        Election storage e = elections[id];
        require(!e.published, "RulesFrozen");
        require(voters.length > 0 && voters.length <= MAX_BATCH, "InvalidBatch");
        for (uint256 i; i < voters.length; ++i) {
            address voter = voters[i];
            require(voter != address(0), "ZeroAddress");
            if (eligible[id][voter] != allowed) {
                eligible[id][voter] = allowed;
                if (allowed) ++e.eligibleCount; else --e.eligibleCount;
                emit EligibilityChanged(id, voter, allowed);
            }
        }
    }

    function publishElection(uint256 id) external exists(id) onlyCreator(id) {
        Election storage e = elections[id];
        require(!e.published, "AlreadyPublished");
        require(block.timestamp < e.startsAt, "StartPassed");
        require(e.eligibleCount > 0, "NoVoters");
        e.published = true;
        emit ElectionPublished(id, e.startsAt, e.endsAt, e.descriptionHash);
    }

    function vote(uint256 id, uint256 optionId) external exists(id) {
        Election storage e = elections[id];
        require(e.published, "NotPublished");
        require(block.timestamp >= e.startsAt && block.timestamp < e.endsAt, "VotingClosed");
        require(eligible[id][msg.sender], "NotEligible");
        require(!hasVoted[id][msg.sender], "AlreadyVoted");
        require(optionId < optionNames[id].length, "InvalidOption");
        hasVoted[id][msg.sender] = true;
        choices[id][msg.sender] = optionId;
        ++tallies[id][optionId];
        ++e.totalVotes;
        emit VoteCast(id, msg.sender, optionId, block.timestamp);
    }

    function getElection(uint256 id) external view exists(id) returns (Election memory) { return elections[id]; }
    function getPhase(uint256 id) external view exists(id) returns (Phase) {
        Election storage e = elections[id];
        if (!e.published) return Phase.Draft;
        if (block.timestamp < e.startsAt) return Phase.Scheduled;
        if (block.timestamp < e.endsAt) return Phase.Active;
        return Phase.Ended;
    }
    function getResults(uint256 id) external view exists(id) returns (string[] memory names, uint256[] memory counts) {
        names = optionNames[id];
        counts = new uint256[](names.length);
        for (uint256 i; i < names.length; ++i) counts[i] = tallies[id][i];
    }
    function getVote(uint256 id, address voter) external view exists(id) returns (bool voted, uint256 optionId) {
        return (hasVoted[id][voter], choices[id][voter]);
    }
}
