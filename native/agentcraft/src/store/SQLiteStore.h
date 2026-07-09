#pragma once

#include "galaxy/GalaxyTypes.h"

#include <string>

struct sqlite3;

namespace agentcraft {

class SQLiteStore {
 public:
  SQLiteStore() = default;
  SQLiteStore(const SQLiteStore&) = delete;
  SQLiteStore& operator=(const SQLiteStore&) = delete;
  ~SQLiteStore();

  bool open(const std::wstring& path, std::string* errorMessage = nullptr);
  bool openDefault(std::string* errorMessage = nullptr);
  bool initialize(std::string* errorMessage = nullptr);
  bool recordTelemetryEvent(const AgentTelemetryEvent& event, std::string* errorMessage = nullptr);
  int eventCount() const;
  void close();

 private:
  sqlite3* db_ = nullptr;

  bool exec(const char* sql, std::string* errorMessage) const;
};

}  // namespace agentcraft
