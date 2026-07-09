#pragma once

#include <string>

namespace agentcraft {

struct GitWorktreeResult {
  bool created = false;
  std::wstring repositoryRoot;
  std::wstring worktreePath;
  std::string branchName;
  std::string message;
};

class GitWorktreeManager {
 public:
  GitWorktreeResult createForMission(const std::wstring& workspacePath, const std::string& missionId) const;
};

}  // namespace agentcraft
