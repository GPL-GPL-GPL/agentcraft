#pragma once

#include "galaxy/GalaxyTypes.h"
#include "runtime/RuntimeAdapter.h"

#include <windows.h>

#include <d2d1.h>
#include <d3d11.h>
#include <d3dcompiler.h>
#include <dwrite.h>
#include <wrl/client.h>

#include <chrono>
#include <optional>
#include <string>
#include <vector>

namespace agentcraft {

struct CameraState {
  float yaw = 0.92f;
  float pitch = -0.70f;
  float distance = 13.8f;
  Vec3 focus;
};

struct RendererStats {
  float cpuFrameMs = 0.0f;
  int drawCalls = 0;
  int planetCount = 0;
  int probeCount = 0;
  int triangleEstimate = 0;
};

struct GalaxyHudState {
  std::vector<std::string> runtimeLines;
  std::vector<std::string> logs;
  std::string statusLine;
  RendererStats stats;
};

class D3D11GalaxyRenderer {
 public:
  bool initialize(HWND hwnd, int width, int height, std::string* errorMessage = nullptr);
  void resize(int width, int height);
  void render(const GalaxyScene& scene, const CameraState& camera, const GalaxyHudState& hud);
  std::optional<GalaxySelection> pick(const GalaxyScene& scene, const CameraState& camera, int x, int y) const;
  void setQualityProfile(const std::string& profile);

 private:
  struct ProjectedPoint {
    D2D1_POINT_2F point{};
    float depth = 0.0f;
    float scale = 1.0f;
    bool visible = false;
  };

  HWND hwnd_ = nullptr;
  int width_ = 1;
  int height_ = 1;
  std::string qualityProfile_ = "balanced";

  Microsoft::WRL::ComPtr<ID3D11Device> d3dDevice_;
  Microsoft::WRL::ComPtr<ID3D11DeviceContext> d3dContext_;
  Microsoft::WRL::ComPtr<IDXGISwapChain> swapChain_;
  Microsoft::WRL::ComPtr<ID3D11RenderTargetView> backBufferRtv_;
  Microsoft::WRL::ComPtr<ID3D11VertexShader> backdropVertexShader_;
  Microsoft::WRL::ComPtr<ID3D11PixelShader> backdropPixelShader_;
  Microsoft::WRL::ComPtr<ID3D11Buffer> backdropConstants_;
  Microsoft::WRL::ComPtr<ID3D11VertexShader> sceneVertexShader_;
  Microsoft::WRL::ComPtr<ID3D11PixelShader> scenePixelShader_;
  Microsoft::WRL::ComPtr<ID3D11InputLayout> sceneInputLayout_;
  Microsoft::WRL::ComPtr<ID3D11Buffer> sceneVertexBuffer_;
  Microsoft::WRL::ComPtr<ID3D11BlendState> sceneBlendState_;
  Microsoft::WRL::ComPtr<ID2D1Factory> d2dFactory_;
  Microsoft::WRL::ComPtr<ID2D1RenderTarget> d2dTarget_;
  Microsoft::WRL::ComPtr<IDWriteFactory> dwriteFactory_;
  Microsoft::WRL::ComPtr<IDWriteTextFormat> labelFormat_;
  Microsoft::WRL::ComPtr<IDWriteTextFormat> labelSmallFormat_;
  Microsoft::WRL::ComPtr<IDWriteTextFormat> hudTitleFormat_;
  Microsoft::WRL::ComPtr<IDWriteTextFormat> hudBodyFormat_;
  Microsoft::WRL::ComPtr<IDWriteTextFormat> hudMonoFormat_;
  std::chrono::steady_clock::time_point startedAt_{std::chrono::steady_clock::now()};

  bool createDeviceResources(std::string* errorMessage);
  bool createSurfaceTarget(std::string* errorMessage);
  bool createBackdropResources(std::string* errorMessage);
  bool createSceneResources(std::string* errorMessage);
  void createTextFormats();
  void discardSurfaceTarget();

  ProjectedPoint project(const Vec3& world, const CameraState& camera) const;
  void renderBackdrop(const CameraState& camera);
  void renderGalaxyObjects(const GalaxyScene& scene, const CameraState& camera);
  void drawStarfield();
  void drawHyperlanes(const GalaxyScene& scene, const CameraState& camera, int& drawCalls);
  void drawPlanets(const GalaxyScene& scene, const CameraState& camera, int& drawCalls);
  void drawProbes(const GalaxyScene& scene, const CameraState& camera, int& drawCalls);
  void drawConsole(const GalaxyScene& scene, const GalaxyHudState& hud, int& drawCalls);
  void drawRuntimeOverlay(const GalaxyHudState& hud, int& drawCalls);
  void drawText(const std::string& text, const D2D1_RECT_F& rect, IDWriteTextFormat* format, const Color& color);
  Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> brush(const Color& color);
  Microsoft::WRL::ComPtr<ID2D1LinearGradientBrush> linearBrush(const D2D1_POINT_2F& start, const D2D1_POINT_2F& end, Color top, Color bottom);
  Microsoft::WRL::ComPtr<ID2D1RadialGradientBrush> radialBrush(const D2D1_POINT_2F& center, float radiusX, float radiusY, Color inner, Color outer);
};

}  // namespace agentcraft
