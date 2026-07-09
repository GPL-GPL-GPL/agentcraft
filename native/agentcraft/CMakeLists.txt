cmake_minimum_required(VERSION 3.24)

project(AgentCraftNative LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_compile_definitions(UNICODE _UNICODE NOMINMAX WIN32_LEAN_AND_MEAN)

set(AGENTCRAFT_NATIVE_SOURCES
  src/app/NativeGalaxyApp.cpp
  src/galaxy/GalaxyScene.cpp
  src/galaxy/Telemetry.cpp
  src/platform/GitWorktree.cpp
  src/platform/ProcessRunner.cpp
  src/runtime/RuntimeAdapter.cpp
  src/store/SQLiteStore.cpp
  src/render/D3D11GalaxyRenderer.cpp
  src/main.cpp
)

add_executable(agentcraft_native WIN32 ${AGENTCRAFT_NATIVE_SOURCES})
target_include_directories(agentcraft_native PRIVATE src)
target_link_libraries(agentcraft_native PRIVATE
  d3d11
  dxgi
  d3dcompiler
  d2d1
  dwrite
  winsqlite3
  shell32
  ole32
)

add_executable(agentcraft_native_tests
  src/galaxy/GalaxyScene.cpp
  src/galaxy/Telemetry.cpp
  src/platform/GitWorktree.cpp
  src/platform/ProcessRunner.cpp
  src/runtime/RuntimeAdapter.cpp
  src/store/SQLiteStore.cpp
  tests/GalaxyCoreTests.cpp
)
target_include_directories(agentcraft_native_tests PRIVATE src)
target_link_libraries(agentcraft_native_tests PRIVATE winsqlite3 shell32 ole32)

enable_testing()
add_test(NAME agentcraft_native_tests COMMAND agentcraft_native_tests)
