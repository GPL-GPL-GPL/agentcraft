#include "platform/GitWorktree.h"

#include "platform/ProcessRunner.h"

#include <filesystem>

namespace agentcraft {
namespace {

std::string trim(std::string value) {
  const auto first = value.find_first_not_of(" \t\r\n");
  if (first == std::string::npos) {
    return {};
  }
  const auto last = value.find_last_not_of(" \t\r\n");
  return value.substr(first, last - first + 1);
}

std::wstring sanitizePathPart(const std::string& value) {
  std::wstring out;
  for (char ch : value) {
    const bool ok = (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '-' || ch == '_';
    out.push_back(ok ? static_cast<wchar_t>(ch) : L'-');
  }
  return out.empty() ? L"mission" : out;
}

ProcessResult runGit(const std::wstring& git, const std::vector<std::wstring>& args, const std::wstring& cwd, DWORD timeoutMs) {
  ProcessStartInfo info;
  info.executablePath = git;
  info.arguments = args;
  info.workingDirectory = cwd;
  std::wstring ignored;
  return ProcessRunner::runAndWait(info, timeoutMs, &ignored);
}

}  // namespace

GitWorktreeResult GitWorktreeManager::createForMission(const std::wstring& workspacePath, const std::string& missionId) const {
  GitWorktreeResult result;
  const auto git = ProcessRunner::findExecutable(L"git");
  if (!git) {
    result.message = "Git executable not found; mission isolation cannot start.";
    return result;
  }

  ProcessResult rootResult = runGit(
      *git,
      {L"-C", workspacePath, L"rev-parse", L"--show-toplevel"},
      workspacePath,
      30000);
  if (rootResult.exitCode != 0) {
    result.message = "Selected workspace is not a Git repository; mission was not spawned.";
    return result;
  }

  result.repositoryRoot = widen(trim(rootResult.stdoutText));
  if (result.repositoryRoot.empty()) {
    result.message = "Git repository root could not be resolved.";
    return result;
  }

  result.branchName = "agentcraft/" + missionId;
  const std::filesystem::path worktreeRoot = std::filesystem::path(result.repositoryRoot) / L".agentcraft" / L"worktrees";
  std::error_code ec;
  std::filesystem::create_directories(worktreeRoot, ec);
  if (ec) {
    result.message = "Could not create AgentCraft worktree folder: " + ec.message();
    return result;
  }

  const std::filesystem::path worktreePath = worktreeRoot / sanitizePathPart(missionId);
  result.worktreePath = worktreePath.wstring();
  if (std::filesystem::exists(worktreePath, ec)) {
    result.message = "Mission worktree path already exists; choose a new mission id.";
    return result;
  }

  ProcessResult addResult = runGit(
      *git,
      {L"-C", result.repositoryRoot, L"worktree", L"add", L"-b", widen(result.branchName), result.worktreePath, L"HEAD"},
      result.repositoryRoot,
      120000);
  if (addResult.exitCode != 0) {
    result.message = "Git worktree creation failed: " + trim(addResult.stderrText + " " + addResult.stdoutText);
    return result;
  }

  result.created = true;
  result.message = "Created branch " + result.branchName + " at " + narrow(result.worktreePath) + ".";
  return result;
}

}  // namespace agentcraft
