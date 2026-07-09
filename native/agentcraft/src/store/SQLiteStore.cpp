#include "store/SQLiteStore.h"

#include <shlobj.h>
#include <winsqlite/winsqlite3.h>

#include <sstream>

namespace agentcraft {
namespace {

std::wstring defaultStorePath() {
  PWSTR localAppData = nullptr;
  std::wstring base;
  if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, nullptr, &localAppData)) && localAppData) {
    base = localAppData;
    CoTaskMemFree(localAppData);
  } else {
    wchar_t tempPath[MAX_PATH] = {};
    GetTempPathW(MAX_PATH, tempPath);
    base = tempPath;
  }

  const std::wstring folder = base + L"\\AgentCraftNative";
  CreateDirectoryW(folder.c_str(), nullptr);
  return folder + L"\\agentcraft-native.sqlite";
}

std::string payloadFor(const AgentTelemetryEvent& event) {
  std::ostringstream out;
  out << "{"
      << "\"event\":\"" << event.event << "\","
      << "\"missionId\":\"" << event.missionId << "\","
      << "\"agentId\":\"" << event.agentId << "\","
      << "\"skill\":\"" << event.skill << "\","
      << "\"file\":\"" << event.file << "\","
      << "\"ruleFile\":\"" << event.ruleFile << "\","
      << "\"message\":\"" << event.message << "\""
      << "}";
  return out.str();
}

}  // namespace

SQLiteStore::~SQLiteStore() {
  close();
}

bool SQLiteStore::open(const std::wstring& path, std::string* errorMessage) {
  close();
  const int rc = sqlite3_open16(path.c_str(), &db_);
  if (rc != SQLITE_OK) {
    if (errorMessage) {
      *errorMessage = db_ ? sqlite3_errmsg(db_) : "sqlite3_open16 failed.";
    }
    close();
    return false;
  }
  return true;
}

bool SQLiteStore::openDefault(std::string* errorMessage) {
  return open(defaultStorePath(), errorMessage);
}

bool SQLiteStore::initialize(std::string* errorMessage) {
  constexpr const char* sql =
      "PRAGMA journal_mode=WAL;"
      "CREATE TABLE IF NOT EXISTS schema_migrations ("
      "  version INTEGER PRIMARY KEY,"
      "  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP"
      ");"
      "INSERT OR IGNORE INTO schema_migrations(version) VALUES (1);"
      "CREATE TABLE IF NOT EXISTS mission_events ("
      "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
      "  mission_id TEXT NOT NULL,"
      "  agent_id TEXT NOT NULL,"
      "  event_name TEXT NOT NULL,"
      "  payload TEXT NOT NULL,"
      "  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP"
      ");"
      "CREATE INDEX IF NOT EXISTS idx_mission_events_mission ON mission_events(mission_id, id);";
  return exec(sql, errorMessage);
}

bool SQLiteStore::recordTelemetryEvent(const AgentTelemetryEvent& event, std::string* errorMessage) {
  if (!db_) {
    if (errorMessage) {
      *errorMessage = "SQLite store is not open.";
    }
    return false;
  }

  sqlite3_stmt* stmt = nullptr;
  constexpr const char* sql =
      "INSERT INTO mission_events(mission_id, agent_id, event_name, payload) VALUES (?, ?, ?, ?);";
  const int prepare = sqlite3_prepare_v2(db_, sql, -1, &stmt, nullptr);
  if (prepare != SQLITE_OK) {
    if (errorMessage) {
      *errorMessage = sqlite3_errmsg(db_);
    }
    return false;
  }

  const std::string payload = payloadFor(event);
  sqlite3_bind_text(stmt, 1, event.missionId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 2, event.agentId.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 3, event.event.c_str(), -1, SQLITE_TRANSIENT);
  sqlite3_bind_text(stmt, 4, payload.c_str(), -1, SQLITE_TRANSIENT);

  const int step = sqlite3_step(stmt);
  sqlite3_finalize(stmt);
  if (step != SQLITE_DONE) {
    if (errorMessage) {
      *errorMessage = sqlite3_errmsg(db_);
    }
    return false;
  }
  return true;
}

int SQLiteStore::eventCount() const {
  if (!db_) {
    return 0;
  }
  sqlite3_stmt* stmt = nullptr;
  if (sqlite3_prepare_v2(db_, "SELECT COUNT(*) FROM mission_events;", -1, &stmt, nullptr) != SQLITE_OK) {
    return 0;
  }
  int count = 0;
  if (sqlite3_step(stmt) == SQLITE_ROW) {
    count = sqlite3_column_int(stmt, 0);
  }
  sqlite3_finalize(stmt);
  return count;
}

void SQLiteStore::close() {
  if (db_) {
    sqlite3_close(db_);
    db_ = nullptr;
  }
}

bool SQLiteStore::exec(const char* sql, std::string* errorMessage) const {
  if (!db_) {
    if (errorMessage) {
      *errorMessage = "SQLite store is not open.";
    }
    return false;
  }
  char* sqliteError = nullptr;
  const int rc = sqlite3_exec(db_, sql, nullptr, nullptr, &sqliteError);
  if (rc != SQLITE_OK) {
    if (errorMessage) {
      *errorMessage = sqliteError ? sqliteError : sqlite3_errmsg(db_);
    }
    sqlite3_free(sqliteError);
    return false;
  }
  return true;
}

}  // namespace agentcraft
