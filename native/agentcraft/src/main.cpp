#include "app/NativeGalaxyApp.h"

#include <windows.h>

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int showCommand) {
  agentcraft::NativeGalaxyApp app;
  return app.run(instance, showCommand);
}
