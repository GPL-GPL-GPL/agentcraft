#include "platform/ProcessRunner.h"

#include <algorithm>
#include <cwctype>
#include <sstream>

namespace agentcraft {
namespace {

constexpr DWORD kPipeReadChunk = 16384;

bool existsFile(const std::wstring& path) {
  const DWORD attributes = GetFileAttributesW(path.c_str());
  return attributes != INVALID_FILE_ATTRIBUTES && (attributes & FILE_ATTRIBUTE_DIRECTORY) == 0;
}

std::wstring getEnvironmentVariable(const wchar_t* name) {
  const DWORD required = GetEnvironmentVariableW(name, nullptr, 0);
  if (required == 0) {
    return {};
  }
  std::wstring value(required, L'\0');
  const DWORD written = GetEnvironmentVariableW(name, value.data(), required);
  if (written == 0) {
    return {};
  }
  value.resize(written);
  return value;
}

std::wstring extensionOf(const std::wstring& path) {
  const auto slash = path.find_last_of(L"\\/");
  const auto dot = path.find_last_of(L'.');
  if (dot == std::wstring::npos || (slash != std::wstring::npos && dot < slash)) {
    return {};
  }
  std::wstring ext = path.substr(dot);
  std::transform(ext.begin(), ext.end(), ext.begin(), [](wchar_t ch) {
    return static_cast<wchar_t>(std::towlower(ch));
  });
  return ext;
}

bool isBatchLike(const std::wstring& path) {
  const std::wstring ext = extensionOf(path);
  return ext == L".cmd" || ext == L".bat";
}

void closeHandle(HANDLE& handle) {
  if (handle) {
    CloseHandle(handle);
    handle = nullptr;
  }
}

std::wstring windowsCommandProcessor() {
  wchar_t systemDir[MAX_PATH] = {};
  const UINT count = GetSystemDirectoryW(systemDir, MAX_PATH);
  if (count == 0 || count >= MAX_PATH) {
    return L"cmd.exe";
  }
  return std::wstring(systemDir) + L"\\cmd.exe";
}

}  // namespace

std::string narrow(const std::wstring& value) {
  if (value.empty()) {
    return {};
  }
  const int required = WideCharToMultiByte(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), nullptr, 0, nullptr, nullptr);
  if (required <= 0) {
    return {};
  }
  std::string out(static_cast<size_t>(required), '\0');
  WideCharToMultiByte(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), out.data(), required, nullptr, nullptr);
  return out;
}

std::wstring widen(const std::string& value) {
  if (value.empty()) {
    return {};
  }
  const int required = MultiByteToWideChar(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), nullptr, 0);
  if (required <= 0) {
    return {};
  }
  std::wstring out(static_cast<size_t>(required), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, value.c_str(), static_cast<int>(value.size()), out.data(), required);
  return out;
}

ChildProcess::ChildProcess(ChildProcess&& other) noexcept {
  *this = std::move(other);
}

ChildProcess& ChildProcess::operator=(ChildProcess&& other) noexcept {
  if (this == &other) {
    return *this;
  }
  close();
  process_ = other.process_;
  thread_ = other.thread_;
  stdinWrite_ = other.stdinWrite_;
  stdoutRead_ = other.stdoutRead_;
  stderrRead_ = other.stderrRead_;
  processId_ = other.processId_;
  other.process_ = nullptr;
  other.thread_ = nullptr;
  other.stdinWrite_ = nullptr;
  other.stdoutRead_ = nullptr;
  other.stderrRead_ = nullptr;
  other.processId_ = 0;
  return *this;
}

ChildProcess::~ChildProcess() {
  close();
}

bool ChildProcess::valid() const {
  return process_ != nullptr;
}

DWORD ChildProcess::processId() const {
  return processId_;
}

bool ChildProcess::isRunning() const {
  if (!process_) {
    return false;
  }
  DWORD exitCode = 0;
  if (!GetExitCodeProcess(process_, &exitCode)) {
    return false;
  }
  return exitCode == STILL_ACTIVE;
}

ProcessOutput ChildProcess::pollOutput() {
  return ProcessOutput{readAvailable(stdoutRead_), readAvailable(stderrRead_)};
}

void ChildProcess::stop() {
  if (isRunning()) {
    TerminateProcess(process_, 1);
  }
}

void ChildProcess::close() {
  closeHandle(stdinWrite_);
  closeHandle(stdoutRead_);
  closeHandle(stderrRead_);
  closeHandle(thread_);
  closeHandle(process_);
  processId_ = 0;
}

std::string ChildProcess::readAvailable(HANDLE pipe) {
  if (!pipe) {
    return {};
  }

  std::string output;
  for (;;) {
    DWORD available = 0;
    if (!PeekNamedPipe(pipe, nullptr, 0, nullptr, &available, nullptr) || available == 0) {
      break;
    }

    const DWORD toRead = std::min<DWORD>(available, kPipeReadChunk);
    std::string buffer(toRead, '\0');
    DWORD read = 0;
    if (!ReadFile(pipe, buffer.data(), toRead, &read, nullptr) || read == 0) {
      break;
    }
    buffer.resize(read);
    output += buffer;
  }
  return output;
}

std::optional<std::wstring> ProcessRunner::findExecutable(const std::wstring& commandName) {
  if (commandName.empty()) {
    return std::nullopt;
  }

  const bool hasDirectory = commandName.find_first_of(L"\\/") != std::wstring::npos;
  const bool hasExtension = !extensionOf(commandName).empty();
  if (hasDirectory) {
    if (existsFile(commandName)) {
      return commandName;
    }
    if (!hasExtension) {
      for (const auto& ext : pathExtensions()) {
        const std::wstring candidate = commandName + ext;
        if (existsFile(candidate)) {
          return candidate;
        }
      }
    }
    return std::nullopt;
  }

  for (const auto& dir : pathDirectories()) {
    const std::wstring base = dir.empty() ? commandName : dir + L"\\" + commandName;
    if (hasExtension && existsFile(base)) {
      return base;
    }
    if (!hasExtension) {
      for (const auto& ext : pathExtensions()) {
        const std::wstring candidate = base + ext;
        if (existsFile(candidate)) {
          return candidate;
        }
      }
    }
  }

  return std::nullopt;
}

std::optional<ChildProcess> ProcessRunner::spawn(const ProcessStartInfo& startInfo, std::wstring* errorMessage) {
  SECURITY_ATTRIBUTES securityAttributes{};
  securityAttributes.nLength = sizeof(SECURITY_ATTRIBUTES);
  securityAttributes.bInheritHandle = TRUE;

  HANDLE stdoutRead = nullptr;
  HANDLE stdoutWrite = nullptr;
  HANDLE stderrRead = nullptr;
  HANDLE stderrWrite = nullptr;
  HANDLE stdinRead = nullptr;
  HANDLE stdinWrite = nullptr;

  auto fail = [&](const wchar_t* message) -> std::optional<ChildProcess> {
    if (errorMessage) {
      *errorMessage = message;
    }
    closeHandle(stdoutRead);
    closeHandle(stdoutWrite);
    closeHandle(stderrRead);
    closeHandle(stderrWrite);
    closeHandle(stdinRead);
    closeHandle(stdinWrite);
    return std::nullopt;
  };

  if (!CreatePipe(&stdoutRead, &stdoutWrite, &securityAttributes, 0) ||
      !CreatePipe(&stderrRead, &stderrWrite, &securityAttributes, 0) ||
      !CreatePipe(&stdinRead, &stdinWrite, &securityAttributes, 0)) {
    return fail(L"CreatePipe failed.");
  }
  SetHandleInformation(stdoutRead, HANDLE_FLAG_INHERIT, 0);
  SetHandleInformation(stderrRead, HANDLE_FLAG_INHERIT, 0);
  SetHandleInformation(stdinWrite, HANDLE_FLAG_INHERIT, 0);

  std::wstring applicationName = startInfo.executablePath;
  std::wstring commandLine = quoteArgument(startInfo.executablePath);
  for (const auto& argument : startInfo.arguments) {
    commandLine += L" ";
    commandLine += quoteArgument(argument);
  }

  if (isBatchLike(startInfo.executablePath)) {
    applicationName = windowsCommandProcessor();
    commandLine = quoteArgument(applicationName) + L" /d /s /c " + quoteArgument(commandLine);
  }

  STARTUPINFOW startupInfo{};
  startupInfo.cb = sizeof(startupInfo);
  startupInfo.dwFlags = STARTF_USESTDHANDLES;
  startupInfo.hStdInput = stdinRead;
  startupInfo.hStdOutput = stdoutWrite;
  startupInfo.hStdError = stderrWrite;

  PROCESS_INFORMATION processInformation{};
  std::vector<wchar_t> mutableCommandLine(commandLine.begin(), commandLine.end());
  mutableCommandLine.push_back(L'\0');

  const DWORD creationFlags = startInfo.hiddenWindow ? CREATE_NO_WINDOW : 0;
  const BOOL created = CreateProcessW(
      applicationName.c_str(),
      mutableCommandLine.data(),
      nullptr,
      nullptr,
      TRUE,
      creationFlags,
      nullptr,
      startInfo.workingDirectory.empty() ? nullptr : startInfo.workingDirectory.c_str(),
      &startupInfo,
      &processInformation);

  closeHandle(stdoutWrite);
  closeHandle(stderrWrite);
  closeHandle(stdinRead);

  if (!created) {
    if (errorMessage) {
      std::wstringstream stream;
      stream << L"CreateProcess failed with Win32 error " << GetLastError() << L".";
      *errorMessage = stream.str();
    }
    closeHandle(stdoutRead);
    closeHandle(stderrRead);
    closeHandle(stdinWrite);
    return std::nullopt;
  }

  ChildProcess child;
  child.process_ = processInformation.hProcess;
  child.thread_ = processInformation.hThread;
  child.stdinWrite_ = stdinWrite;
  child.stdoutRead_ = stdoutRead;
  child.stderrRead_ = stderrRead;
  child.processId_ = processInformation.dwProcessId;
  return child;
}

ProcessResult ProcessRunner::runAndWait(const ProcessStartInfo& startInfo, DWORD timeoutMs, std::wstring* errorMessage) {
  ProcessResult result;
  auto process = spawn(startInfo, errorMessage);
  if (!process) {
    result.exitCode = 1;
    return result;
  }

  const DWORD start = GetTickCount();
  for (;;) {
    ProcessOutput output = process->pollOutput();
    result.stdoutText += output.stdoutText;
    result.stderrText += output.stderrText;

    const DWORD wait = WaitForSingleObject(process->process_, 10);
    if (wait == WAIT_OBJECT_0) {
      ProcessOutput tail = process->pollOutput();
      result.stdoutText += tail.stdoutText;
      result.stderrText += tail.stderrText;
      DWORD exitCode = 0;
      GetExitCodeProcess(process->process_, &exitCode);
      result.exitCode = exitCode;
      return result;
    }

    if (timeoutMs > 0 && GetTickCount() - start > timeoutMs) {
      result.timedOut = true;
      process->stop();
      result.exitCode = WAIT_TIMEOUT;
      ProcessOutput tail = process->pollOutput();
      result.stdoutText += tail.stdoutText;
      result.stderrText += tail.stderrText;
      return result;
    }
  }
}

std::wstring ProcessRunner::quoteArgument(const std::wstring& argument) {
  if (argument.empty()) {
    return L"\"\"";
  }

  const bool needsQuotes = argument.find_first_of(L" \t\n\v\"") != std::wstring::npos;
  if (!needsQuotes) {
    return argument;
  }

  std::wstring quoted = L"\"";
  size_t backslashes = 0;
  for (wchar_t ch : argument) {
    if (ch == L'\\') {
      ++backslashes;
      continue;
    }
    if (ch == L'"') {
      quoted.append(backslashes * 2 + 1, L'\\');
      quoted.push_back(ch);
      backslashes = 0;
      continue;
    }
    quoted.append(backslashes, L'\\');
    backslashes = 0;
    quoted.push_back(ch);
  }
  quoted.append(backslashes * 2, L'\\');
  quoted.push_back(L'"');
  return quoted;
}

std::vector<std::wstring> ProcessRunner::pathExtensions() {
  std::wstring pathext = getEnvironmentVariable(L"PATHEXT");
  if (pathext.empty()) {
    pathext = L".COM;.EXE;.BAT;.CMD";
  }

  std::vector<std::wstring> extensions;
  size_t start = 0;
  while (start <= pathext.size()) {
    const size_t end = pathext.find(L';', start);
    std::wstring ext = pathext.substr(start, end == std::wstring::npos ? std::wstring::npos : end - start);
    if (!ext.empty()) {
      std::transform(ext.begin(), ext.end(), ext.begin(), [](wchar_t ch) {
        return static_cast<wchar_t>(std::towlower(ch));
      });
      extensions.push_back(ext);
    }
    if (end == std::wstring::npos) {
      break;
    }
    start = end + 1;
  }
  return extensions;
}

std::vector<std::wstring> ProcessRunner::pathDirectories() {
  const std::wstring path = getEnvironmentVariable(L"PATH");
  std::vector<std::wstring> directories;
  size_t start = 0;
  while (start <= path.size()) {
    const size_t end = path.find(L';', start);
    std::wstring dir = path.substr(start, end == std::wstring::npos ? std::wstring::npos : end - start);
    if (!dir.empty() && dir.front() == L'"' && dir.back() == L'"') {
      dir = dir.substr(1, dir.size() - 2);
    }
    if (!dir.empty()) {
      directories.push_back(dir);
    }
    if (end == std::wstring::npos) {
      break;
    }
    start = end + 1;
  }
  return directories;
}

}  // namespace agentcraft
