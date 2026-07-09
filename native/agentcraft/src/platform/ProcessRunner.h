#pragma once

#include <windows.h>

#include <map>
#include <optional>
#include <string>
#include <vector>

namespace agentcraft {

struct ProcessStartInfo {
  std::wstring executablePath;
  std::vector<std::wstring> arguments;
  std::wstring workingDirectory;
  bool hiddenWindow = true;
};

struct ProcessOutput {
  std::string stdoutText;
  std::string stderrText;
};

struct ProcessResult {
  DWORD exitCode = 1;
  std::string stdoutText;
  std::string stderrText;
  bool timedOut = false;
};

class ChildProcess {
 public:
  ChildProcess() = default;
  ChildProcess(const ChildProcess&) = delete;
  ChildProcess& operator=(const ChildProcess&) = delete;
  ChildProcess(ChildProcess&& other) noexcept;
  ChildProcess& operator=(ChildProcess&& other) noexcept;
  ~ChildProcess();

  bool valid() const;
  DWORD processId() const;
  bool isRunning() const;
  ProcessOutput pollOutput();
  void stop();

 private:
  friend class ProcessRunner;

  HANDLE process_ = nullptr;
  HANDLE thread_ = nullptr;
  HANDLE stdinWrite_ = nullptr;
  HANDLE stdoutRead_ = nullptr;
  HANDLE stderrRead_ = nullptr;
  DWORD processId_ = 0;

  void close();
  static std::string readAvailable(HANDLE pipe);
};

class ProcessRunner {
 public:
  static std::optional<std::wstring> findExecutable(const std::wstring& commandName);
  static std::optional<ChildProcess> spawn(const ProcessStartInfo& startInfo, std::wstring* errorMessage);
  static ProcessResult runAndWait(const ProcessStartInfo& startInfo, DWORD timeoutMs, std::wstring* errorMessage);

 private:
  static std::wstring quoteArgument(const std::wstring& argument);
  static std::vector<std::wstring> pathExtensions();
  static std::vector<std::wstring> pathDirectories();
};

std::string narrow(const std::wstring& value);
std::wstring widen(const std::string& value);

}  // namespace agentcraft
