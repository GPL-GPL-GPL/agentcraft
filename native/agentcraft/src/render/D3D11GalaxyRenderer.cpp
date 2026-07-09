#include "render/D3D11GalaxyRenderer.h"

#include "galaxy/GalaxyDesignTokens.h"

#include <algorithm>
#include <array>
#include <chrono>
#include <cmath>
#include <cstring>
#include <numeric>
#include <sstream>

namespace agentcraft {
namespace {

constexpr float kConsoleHeight = 226.0f;
constexpr float kPi = 3.1415926535f;

struct BackdropConstants {
  float time = 0.0f;
  float width = 1.0f;
  float height = 1.0f;
  float cameraYaw = 0.0f;
  Color voidBase;
  Color voidSecondary;
  Color nebulaCore;
  Color nebulaRift;
  Color starCore;
};

struct SceneVertex {
  float x = 0.0f;
  float y = 0.0f;
  float u = 0.0f;
  float v = 0.0f;
  Color color;
  Color glow;
  float mode = 0.0f;
  float seed = 0.0f;
  float intensity = 1.0f;
  float pad = 0.0f;
};

Color alpha(Color color, float value) {
  color.a = value;
  return color;
}

Color shade(Color color, float factor, float opacity = -1.0f) {
  color.r = std::clamp(color.r * factor, 0.0f, 1.0f);
  color.g = std::clamp(color.g * factor, 0.0f, 1.0f);
  color.b = std::clamp(color.b * factor, 0.0f, 1.0f);
  if (opacity >= 0.0f) {
    color.a = opacity;
  }
  return color;
}

Color statusColor(PlanetStatus status) {
  switch (status) {
    case PlanetStatus::Active:
      return tokens::kAccentPrimary;
    case PlanetStatus::Warning:
      return tokens::kAccentWarning;
    case PlanetStatus::Blocked:
      return tokens::kAccentBlocked;
    case PlanetStatus::Ready:
      return tokens::kAccentReady;
    case PlanetStatus::Idle:
      return tokens::kTextSecondary;
  }
  return tokens::kTextSecondary;
}

std::wstring wide(const std::string& text) {
  if (text.empty()) {
    return {};
  }
  const int required = MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), nullptr, 0);
  if (required <= 0) {
    return {};
  }
  std::wstring out(static_cast<size_t>(required), L'\0');
  MultiByteToWideChar(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), required);
  return out;
}

D2D1_ELLIPSE ellipseAt(D2D1_POINT_2F center, float radiusX, float radiusY) {
  return D2D1::Ellipse(center, radiusX, radiusY);
}

float squared(float value) {
  return value * value;
}

void appendQuad(
    std::vector<SceneVertex>& vertices,
    D2D1_POINT_2F center,
    float radiusX,
    float radiusY,
    Color color,
    Color glow,
    float mode,
    float seed,
    float intensity) {
  const float left = center.x - radiusX;
  const float right = center.x + radiusX;
  const float top = center.y - radiusY;
  const float bottom = center.y + radiusY;
  const SceneVertex a{left, top, 0.0f, 0.0f, color, glow, mode, seed, intensity, 0.0f};
  const SceneVertex b{right, top, 1.0f, 0.0f, color, glow, mode, seed, intensity, 0.0f};
  const SceneVertex c{right, bottom, 1.0f, 1.0f, color, glow, mode, seed, intensity, 0.0f};
  const SceneVertex d{left, bottom, 0.0f, 1.0f, color, glow, mode, seed, intensity, 0.0f};
  vertices.insert(vertices.end(), {a, b, c, a, c, d});
}

void appendLineQuad(
    std::vector<SceneVertex>& vertices,
    D2D1_POINT_2F a,
    D2D1_POINT_2F b,
    float thickness,
    Color color,
    Color glow,
    float seed,
    float intensity) {
  const float dx = b.x - a.x;
  const float dy = b.y - a.y;
  const float length = std::max(1.0f, std::sqrt(dx * dx + dy * dy));
  const float nx = -dy / length * thickness;
  const float ny = dx / length * thickness;
  const SceneVertex v0{a.x - nx, a.y - ny, 0.0f, 0.0f, color, glow, 2.0f, seed, intensity, 0.0f};
  const SceneVertex v1{a.x + nx, a.y + ny, 0.0f, 1.0f, color, glow, 2.0f, seed, intensity, 0.0f};
  const SceneVertex v2{b.x + nx, b.y + ny, 1.0f, 1.0f, color, glow, 2.0f, seed, intensity, 0.0f};
  const SceneVertex v3{b.x - nx, b.y - ny, 1.0f, 0.0f, color, glow, 2.0f, seed, intensity, 0.0f};
  vertices.insert(vertices.end(), {v0, v1, v2, v0, v2, v3});
}

}  // namespace

bool D3D11GalaxyRenderer::initialize(HWND hwnd, int width, int height, std::string* errorMessage) {
  hwnd_ = hwnd;
  width_ = std::max(1, width);
  height_ = std::max(1, height);
  if (!createDeviceResources(errorMessage)) {
    return false;
  }
  if (!createBackdropResources(errorMessage)) {
    return false;
  }
  if (!createSceneResources(errorMessage)) {
    return false;
  }
  createTextFormats();
  return createSurfaceTarget(errorMessage);
}

void D3D11GalaxyRenderer::resize(int width, int height) {
  width_ = std::max(1, width);
  height_ = std::max(1, height);
  if (!swapChain_) {
    return;
  }
  discardSurfaceTarget();
  swapChain_->ResizeBuffers(0, static_cast<UINT>(width_), static_cast<UINT>(height_), DXGI_FORMAT_UNKNOWN, 0);
  std::string ignored;
  createSurfaceTarget(&ignored);
}

void D3D11GalaxyRenderer::render(const GalaxyScene& scene, const CameraState& camera, const GalaxyHudState& hud) {
  if (!d2dTarget_ || !swapChain_) {
    return;
  }

  const auto frameStart = std::chrono::high_resolution_clock::now();
  int drawCalls = 0;

  renderBackdrop(camera);
  renderGalaxyObjects(scene, camera);

  d2dTarget_->BeginDraw();

  drawStarfield();
  drawHyperlanes(scene, camera, drawCalls);
  drawPlanets(scene, camera, drawCalls);
  drawProbes(scene, camera, drawCalls);
  drawRuntimeOverlay(hud, drawCalls);
  drawConsole(scene, hud, drawCalls);

  const HRESULT end = d2dTarget_->EndDraw();
  if (end == D2DERR_RECREATE_TARGET) {
    discardSurfaceTarget();
    std::string ignored;
    createSurfaceTarget(&ignored);
  }

  swapChain_->Present(1, 0);
  (void)frameStart;
}

std::optional<GalaxySelection> D3D11GalaxyRenderer::pick(const GalaxyScene& scene, const CameraState& camera, int x, int y) const {
  float bestDistance = 1.0e9f;
  std::optional<GalaxySelection> selected;
  for (const auto& planet : scene.planets) {
    const ProjectedPoint projected = project(planet.position, camera);
    if (!projected.visible) {
      continue;
    }
    const float radius = std::max(18.0f, planet.radius * projected.scale + 12.0f);
    const float dx = projected.point.x - static_cast<float>(x);
    const float dy = projected.point.y - static_cast<float>(y);
    const float dist = squared(dx) + squared(dy);
    if (dist <= radius * radius && dist < bestDistance) {
      bestDistance = dist;
      selected = GalaxySelection{planet.id, true, false};
    }
  }

  for (const auto& probe : scene.probes) {
    const ProjectedPoint projected = project(probe.position, camera);
    if (!projected.visible) {
      continue;
    }
    const float radius = 13.0f;
    const float dx = projected.point.x - static_cast<float>(x);
    const float dy = projected.point.y - static_cast<float>(y);
    const float dist = squared(dx) + squared(dy);
    if (dist <= radius * radius && dist < bestDistance) {
      bestDistance = dist;
      selected = GalaxySelection{probe.id, false, true};
    }
  }

  return selected;
}

void D3D11GalaxyRenderer::setQualityProfile(const std::string& profile) {
  qualityProfile_ = profile;
}

bool D3D11GalaxyRenderer::createDeviceResources(std::string* errorMessage) {
  DXGI_SWAP_CHAIN_DESC swapDesc{};
  swapDesc.BufferDesc.Width = static_cast<UINT>(width_);
  swapDesc.BufferDesc.Height = static_cast<UINT>(height_);
  swapDesc.BufferDesc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  swapDesc.BufferDesc.RefreshRate.Numerator = 60;
  swapDesc.BufferDesc.RefreshRate.Denominator = 1;
  swapDesc.SampleDesc.Count = 1;
  swapDesc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  swapDesc.BufferCount = 1;
  swapDesc.OutputWindow = hwnd_;
  swapDesc.Windowed = TRUE;
  swapDesc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;

  D3D_FEATURE_LEVEL requested[] = {
      D3D_FEATURE_LEVEL_11_0,
      D3D_FEATURE_LEVEL_10_1,
      D3D_FEATURE_LEVEL_10_0,
  };
  D3D_FEATURE_LEVEL created = D3D_FEATURE_LEVEL_10_0;
  const HRESULT d3dResult = D3D11CreateDeviceAndSwapChain(
      nullptr,
      D3D_DRIVER_TYPE_HARDWARE,
      nullptr,
      D3D11_CREATE_DEVICE_BGRA_SUPPORT,
      requested,
      ARRAYSIZE(requested),
      D3D11_SDK_VERSION,
      &swapDesc,
      &swapChain_,
      &d3dDevice_,
      &created,
      &d3dContext_);
  if (FAILED(d3dResult)) {
    if (errorMessage) {
      *errorMessage = "D3D11CreateDeviceAndSwapChain failed.";
    }
    return false;
  }

  const HRESULT d2dResult = D2D1CreateFactory(
      D2D1_FACTORY_TYPE_SINGLE_THREADED,
      __uuidof(ID2D1Factory),
      nullptr,
      reinterpret_cast<void**>(d2dFactory_.GetAddressOf()));
  if (FAILED(d2dResult)) {
    if (errorMessage) {
      *errorMessage = "D2D1CreateFactory failed.";
    }
    return false;
  }

  const HRESULT dwriteResult = DWriteCreateFactory(
      DWRITE_FACTORY_TYPE_SHARED,
      __uuidof(IDWriteFactory),
      reinterpret_cast<IUnknown**>(dwriteFactory_.GetAddressOf()));
  if (FAILED(dwriteResult)) {
    if (errorMessage) {
      *errorMessage = "DWriteCreateFactory failed.";
    }
    return false;
  }
  return true;
}

bool D3D11GalaxyRenderer::createSurfaceTarget(std::string* errorMessage) {
  Microsoft::WRL::ComPtr<ID3D11Texture2D> backBuffer;
  const HRESULT textureResult = swapChain_->GetBuffer(0, IID_PPV_ARGS(&backBuffer));
  if (FAILED(textureResult)) {
    if (errorMessage) {
      *errorMessage = "Swap-chain texture acquisition failed.";
    }
    return false;
  }
  const HRESULT rtvResult = d3dDevice_->CreateRenderTargetView(backBuffer.Get(), nullptr, &backBufferRtv_);
  if (FAILED(rtvResult)) {
    if (errorMessage) {
      *errorMessage = "CreateRenderTargetView failed.";
    }
    return false;
  }

  Microsoft::WRL::ComPtr<IDXGISurface> surface;
  const HRESULT bufferResult = swapChain_->GetBuffer(0, IID_PPV_ARGS(&surface));
  if (FAILED(bufferResult)) {
    if (errorMessage) {
      *errorMessage = "Swap-chain backbuffer acquisition failed.";
    }
    return false;
  }

  const D2D1_RENDER_TARGET_PROPERTIES properties = D2D1::RenderTargetProperties(
      D2D1_RENDER_TARGET_TYPE_HARDWARE,
      D2D1::PixelFormat(DXGI_FORMAT_UNKNOWN, D2D1_ALPHA_MODE_IGNORE),
      96.0f,
      96.0f);
  const HRESULT targetResult = d2dFactory_->CreateDxgiSurfaceRenderTarget(surface.Get(), &properties, &d2dTarget_);
  if (FAILED(targetResult)) {
    if (errorMessage) {
      *errorMessage = "CreateDxgiSurfaceRenderTarget failed.";
    }
    return false;
  }
  d2dTarget_->SetAntialiasMode(D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
  return true;
}

bool D3D11GalaxyRenderer::createBackdropResources(std::string* errorMessage) {
  constexpr const char* shaderSource = R"(
cbuffer BackdropConstants : register(b0) {
  float time;
  float width;
  float height;
  float cameraYaw;
  float4 voidBase;
  float4 voidSecondary;
  float4 nebulaCore;
  float4 nebulaRift;
  float4 starCore;
};

struct VSOut {
  float4 position : SV_Position;
  float2 uv : TEXCOORD0;
};

VSOut mainVS(uint vertexId : SV_VertexID) {
  float2 positions[3] = {
    float2(-1.0, -1.0),
    float2(-1.0,  3.0),
    float2( 3.0, -1.0)
  };
  VSOut output;
  output.position = float4(positions[vertexId], 0.0, 1.0);
  output.uv = positions[vertexId] * float2(0.5, -0.5) + float2(0.5, 0.5);
  return output;
}

float hash21(float2 p) {
  p = frac(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return frac(p.x * p.y);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = frac(p);
  float a = hash21(i);
  float b = hash21(i + float2(1.0, 0.0));
  float c = hash21(i + float2(0.0, 1.0));
  float d = hash21(i + float2(1.0, 1.0));
  float2 u = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
}

float fbm(float2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 5; ++i) {
    value += amplitude * noise(p);
    p = mul(float2x2(1.58, -1.04, 1.04, 1.58), p) + 8.7;
    amplitude *= 0.52;
  }
  return value;
}

float4 mainPS(VSOut input) : SV_Target {
  float2 uv = input.uv;
  float2 aspect = float2(width / max(height, 1.0), 1.0);
  float2 p = (uv - 0.5) * aspect;
  float drift = time * 0.018 + cameraYaw * 0.08;
  float n1 = fbm(p * 3.6 + float2(drift, -drift * 0.7));
  float n2 = fbm(p * 8.5 + float2(-drift * 1.9, drift));
  float rift = smoothstep(0.44, 0.96, n1) * 0.78;
  float cloud = smoothstep(0.34, 0.80, n2) * 0.22;
  float vignette = saturate(1.0 - dot(p, p) * 0.55);
  float3 color = lerp(voidBase.rgb, voidSecondary.rgb, vignette);
  color += nebulaCore.rgb * rift;
  color += nebulaRift.rgb * cloud;

  float2 starGrid = floor(uv * float2(width, height) * 0.34);
  float starSeed = hash21(starGrid);
  float starMask = step(0.9935, starSeed);
  float twinkle = 0.62 + 0.38 * sin(time * 2.1 + starSeed * 47.0);
  color += starCore.rgb * starMask * twinkle;

  float scan = sin((uv.y * height + time * 22.0) * 0.035) * 0.008;
  color += scan;
  return float4(saturate(color), 1.0);
}
)";

  Microsoft::WRL::ComPtr<ID3DBlob> vertexBlob;
  Microsoft::WRL::ComPtr<ID3DBlob> pixelBlob;
  Microsoft::WRL::ComPtr<ID3DBlob> errors;
  const HRESULT vsResult = D3DCompile(shaderSource, std::char_traits<char>::length(shaderSource), nullptr, nullptr, nullptr, "mainVS", "vs_4_0", 0, 0, &vertexBlob, &errors);
  if (FAILED(vsResult)) {
    if (errorMessage) {
      *errorMessage = errors ? static_cast<const char*>(errors->GetBufferPointer()) : "Backdrop vertex shader compilation failed.";
    }
    return false;
  }
  errors.Reset();
  const HRESULT psResult = D3DCompile(shaderSource, std::char_traits<char>::length(shaderSource), nullptr, nullptr, nullptr, "mainPS", "ps_4_0", 0, 0, &pixelBlob, &errors);
  if (FAILED(psResult)) {
    if (errorMessage) {
      *errorMessage = errors ? static_cast<const char*>(errors->GetBufferPointer()) : "Backdrop pixel shader compilation failed.";
    }
    return false;
  }
  if (FAILED(d3dDevice_->CreateVertexShader(vertexBlob->GetBufferPointer(), vertexBlob->GetBufferSize(), nullptr, &backdropVertexShader_)) ||
      FAILED(d3dDevice_->CreatePixelShader(pixelBlob->GetBufferPointer(), pixelBlob->GetBufferSize(), nullptr, &backdropPixelShader_))) {
    if (errorMessage) {
      *errorMessage = "Backdrop shader creation failed.";
    }
    return false;
  }

  D3D11_BUFFER_DESC desc{};
  desc.ByteWidth = sizeof(BackdropConstants);
  desc.Usage = D3D11_USAGE_DYNAMIC;
  desc.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
  desc.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
  if (FAILED(d3dDevice_->CreateBuffer(&desc, nullptr, &backdropConstants_))) {
    if (errorMessage) {
      *errorMessage = "Backdrop constant buffer creation failed.";
    }
    return false;
  }
  return true;
}

bool D3D11GalaxyRenderer::createSceneResources(std::string* errorMessage) {
  constexpr const char* shaderSource = R"(
cbuffer BackdropConstants : register(b0) {
  float time;
  float width;
  float height;
  float cameraYaw;
  float4 voidBase;
  float4 voidSecondary;
  float4 nebulaCore;
  float4 nebulaRift;
  float4 starCore;
};

struct VSIn {
  float2 pixel : POSITION;
  float2 uv : TEXCOORD0;
  float4 color : COLOR0;
  float4 glow : COLOR1;
  float4 params : TEXCOORD1;
};

struct VSOut {
  float4 position : SV_Position;
  float2 uv : TEXCOORD0;
  float4 color : COLOR0;
  float4 glow : COLOR1;
  float4 params : TEXCOORD1;
};

float hash21(float2 p) {
  p = frac(p * float2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return frac(p.x * p.y);
}

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = frac(p);
  float a = hash21(i);
  float b = hash21(i + float2(1.0, 0.0));
  float c = hash21(i + float2(0.0, 1.0));
  float d = hash21(i + float2(1.0, 1.0));
  float2 u = f * f * (3.0 - 2.0 * f);
  return lerp(lerp(a, b, u.x), lerp(c, d, u.x), u.y);
}

float fbm(float2 p) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 4; ++i) {
    value += amplitude * noise(p);
    p = mul(float2x2(1.61, -1.07, 1.07, 1.61), p) + 5.9;
    amplitude *= 0.53;
  }
  return value;
}

VSOut mainVS(VSIn input) {
  VSOut output;
  float2 ndc = float2(input.pixel.x / max(width, 1.0) * 2.0 - 1.0, 1.0 - input.pixel.y / max(height, 1.0) * 2.0);
  output.position = float4(ndc, 0.0, 1.0);
  output.uv = input.uv;
  output.color = input.color;
  output.glow = input.glow;
  output.params = input.params;
  return output;
}

float4 planetPS(VSOut input) {
  float2 q = input.uv * 2.0 - 1.0;
  float d = length(q);
  float sphere = smoothstep(1.0, 0.94, d);
  float atmosphere = smoothstep(1.18, 0.92, d) - sphere * 0.35;
  float z = sqrt(saturate(1.0 - dot(q, q)));
  float3 normal = normalize(float3(q.x, q.y, z));
  float light = saturate(dot(normal, normalize(float3(-0.42, -0.58, 0.70))));
  float bands = sin((input.uv.y + input.params.y * 0.13 + time * 0.018) * 44.0 + sin(input.uv.x * 18.0) * 1.8) * 0.5 + 0.5;
  float clouds = fbm(input.uv * 7.2 + float2(time * 0.022 + input.params.y, -time * 0.016));
  float activePulse = 0.74 + 0.26 * sin(time * 2.3 + input.params.y * 6.2);
  float3 body = input.color.rgb * (0.28 + light * 0.88);
  body += input.glow.rgb * bands * 0.12;
  body = lerp(body, input.glow.rgb, smoothstep(0.58, 0.92, clouds) * 0.22);
  float3 rim = input.glow.rgb * atmosphere * activePulse;
  return float4(saturate(body * sphere + rim), saturate(sphere + atmosphere * 0.72) * input.color.a);
}

float4 probePS(VSOut input) {
  float2 q = abs(input.uv * 2.0 - 1.0);
  float diamond = smoothstep(0.92, 0.70, q.x + q.y);
  float core = smoothstep(0.34, 0.08, length(input.uv - 0.5));
  float pulse = 0.62 + 0.38 * sin(time * 5.2 + input.params.y * 8.0);
  float halo = smoothstep(1.08, 0.20, length(input.uv * 2.0 - 1.0)) * 0.42;
  float3 color = input.color.rgb * (diamond + core * 0.75) + input.glow.rgb * halo * pulse;
  return float4(saturate(color), saturate(diamond + halo * 0.62));
}

float4 lanePS(VSOut input) {
  float across = abs(input.uv.y * 2.0 - 1.0);
  float core = smoothstep(0.76, 0.08, across);
  float bloom = smoothstep(1.0, 0.0, across) * 0.25;
  float packetPhase = frac(input.uv.x - time * (0.18 + input.params.z * 0.42) - input.params.y);
  float packet = exp(-pow(packetPhase - 0.5, 2.0) / 0.006) * input.params.z;
  float pulse = 0.54 + 0.46 * sin(time * (1.8 + input.params.z * 3.8) + input.params.y * 10.0);
  float alpha = saturate((core * (0.24 + 0.55 * input.params.z) + bloom + packet) * pulse);
  float3 color = input.color.rgb * (core + bloom) + input.glow.rgb * packet;
  return float4(saturate(color), alpha * input.color.a);
}

float4 mainPS(VSOut input) : SV_Target {
  if (input.params.x < 0.5) {
    return planetPS(input);
  }
  if (input.params.x < 1.5) {
    return probePS(input);
  }
  return lanePS(input);
}
)";

  Microsoft::WRL::ComPtr<ID3DBlob> vertexBlob;
  Microsoft::WRL::ComPtr<ID3DBlob> pixelBlob;
  Microsoft::WRL::ComPtr<ID3DBlob> errors;
  const HRESULT vsResult = D3DCompile(shaderSource, std::char_traits<char>::length(shaderSource), nullptr, nullptr, nullptr, "mainVS", "vs_4_0", 0, 0, &vertexBlob, &errors);
  if (FAILED(vsResult)) {
    if (errorMessage) {
      *errorMessage = errors ? static_cast<const char*>(errors->GetBufferPointer()) : "Scene vertex shader compilation failed.";
    }
    return false;
  }
  errors.Reset();
  const HRESULT psResult = D3DCompile(shaderSource, std::char_traits<char>::length(shaderSource), nullptr, nullptr, nullptr, "mainPS", "ps_4_0", 0, 0, &pixelBlob, &errors);
  if (FAILED(psResult)) {
    if (errorMessage) {
      *errorMessage = errors ? static_cast<const char*>(errors->GetBufferPointer()) : "Scene pixel shader compilation failed.";
    }
    return false;
  }

  if (FAILED(d3dDevice_->CreateVertexShader(vertexBlob->GetBufferPointer(), vertexBlob->GetBufferSize(), nullptr, &sceneVertexShader_)) ||
      FAILED(d3dDevice_->CreatePixelShader(pixelBlob->GetBufferPointer(), pixelBlob->GetBufferSize(), nullptr, &scenePixelShader_))) {
    if (errorMessage) {
      *errorMessage = "Scene shader creation failed.";
    }
    return false;
  }

  D3D11_INPUT_ELEMENT_DESC layout[] = {
      {"POSITION", 0, DXGI_FORMAT_R32G32_FLOAT, 0, 0, D3D11_INPUT_PER_VERTEX_DATA, 0},
      {"TEXCOORD", 0, DXGI_FORMAT_R32G32_FLOAT, 0, 8, D3D11_INPUT_PER_VERTEX_DATA, 0},
      {"COLOR", 0, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 16, D3D11_INPUT_PER_VERTEX_DATA, 0},
      {"COLOR", 1, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 32, D3D11_INPUT_PER_VERTEX_DATA, 0},
      {"TEXCOORD", 1, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 48, D3D11_INPUT_PER_VERTEX_DATA, 0},
  };
  if (FAILED(d3dDevice_->CreateInputLayout(layout, ARRAYSIZE(layout), vertexBlob->GetBufferPointer(), vertexBlob->GetBufferSize(), &sceneInputLayout_))) {
    if (errorMessage) {
      *errorMessage = "Scene input layout creation failed.";
    }
    return false;
  }

  D3D11_BUFFER_DESC vertexBufferDesc{};
  vertexBufferDesc.ByteWidth = sizeof(SceneVertex) * 8192;
  vertexBufferDesc.Usage = D3D11_USAGE_DYNAMIC;
  vertexBufferDesc.BindFlags = D3D11_BIND_VERTEX_BUFFER;
  vertexBufferDesc.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
  if (FAILED(d3dDevice_->CreateBuffer(&vertexBufferDesc, nullptr, &sceneVertexBuffer_))) {
    if (errorMessage) {
      *errorMessage = "Scene vertex buffer creation failed.";
    }
    return false;
  }

  D3D11_BLEND_DESC blendDesc{};
  blendDesc.RenderTarget[0].BlendEnable = TRUE;
  blendDesc.RenderTarget[0].SrcBlend = D3D11_BLEND_SRC_ALPHA;
  blendDesc.RenderTarget[0].DestBlend = D3D11_BLEND_INV_SRC_ALPHA;
  blendDesc.RenderTarget[0].BlendOp = D3D11_BLEND_OP_ADD;
  blendDesc.RenderTarget[0].SrcBlendAlpha = D3D11_BLEND_ONE;
  blendDesc.RenderTarget[0].DestBlendAlpha = D3D11_BLEND_INV_SRC_ALPHA;
  blendDesc.RenderTarget[0].BlendOpAlpha = D3D11_BLEND_OP_ADD;
  blendDesc.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
  if (FAILED(d3dDevice_->CreateBlendState(&blendDesc, &sceneBlendState_))) {
    if (errorMessage) {
      *errorMessage = "Scene blend state creation failed.";
    }
    return false;
  }

  return true;
}

void D3D11GalaxyRenderer::createTextFormats() {
  dwriteFactory_->CreateTextFormat(L"Bahnschrift", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_CONDENSED, 15.0f, L"en-us", &labelFormat_);
  dwriteFactory_->CreateTextFormat(L"Bahnschrift", nullptr, DWRITE_FONT_WEIGHT_MEDIUM, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_CONDENSED, 12.0f, L"en-us", &labelSmallFormat_);
  dwriteFactory_->CreateTextFormat(L"Bahnschrift", nullptr, DWRITE_FONT_WEIGHT_BOLD, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_CONDENSED, 24.0f, L"en-us", &hudTitleFormat_);
  dwriteFactory_->CreateTextFormat(L"Bahnschrift", nullptr, DWRITE_FONT_WEIGHT_MEDIUM, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_CONDENSED, 14.0f, L"en-us", &hudBodyFormat_);
  dwriteFactory_->CreateTextFormat(L"Consolas", nullptr, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 12.0f, L"en-us", &hudMonoFormat_);
  if (labelFormat_) {
    labelFormat_->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
    labelFormat_->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
  }
  if (labelSmallFormat_) {
    labelSmallFormat_->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
    labelSmallFormat_->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);
  }
  if (hudBodyFormat_) {
    hudBodyFormat_->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_NEAR);
  }
}

void D3D11GalaxyRenderer::discardSurfaceTarget() {
  backBufferRtv_.Reset();
  d2dTarget_.Reset();
}

D3D11GalaxyRenderer::ProjectedPoint D3D11GalaxyRenderer::project(const Vec3& world, const CameraState& camera) const {
  const float cy = std::cos(camera.yaw);
  const float sy = std::sin(camera.yaw);
  const float cp = std::cos(camera.pitch);
  const float sp = std::sin(camera.pitch);

  const float rx = world.x - camera.focus.x;
  const float ry = world.y - camera.focus.y;
  const float rz = world.z - camera.focus.z;

  const float yawX = cy * rx - sy * rz;
  const float yawZ = sy * rx + cy * rz;
  const float pitchY = cp * ry - sp * yawZ;
  const float pitchZ = sp * ry + cp * yawZ + camera.distance;

  if (pitchZ <= 1.0f) {
    return {};
  }

  const float usableHeight = std::max(1.0f, static_cast<float>(height_) - kConsoleHeight);
  const float scale = usableHeight * 0.74f / pitchZ;
  const float centerY = usableHeight * 0.52f;
  return ProjectedPoint{
      D2D1::Point2F(static_cast<float>(width_) * 0.5f + yawX * scale, centerY - pitchY * scale),
      pitchZ,
      scale,
      true,
  };
}

void D3D11GalaxyRenderer::renderBackdrop(const CameraState& camera) {
  if (!backBufferRtv_ || !backdropVertexShader_ || !backdropPixelShader_ || !backdropConstants_) {
    return;
  }

  D3D11_MAPPED_SUBRESOURCE mapped{};
  if (SUCCEEDED(d3dContext_->Map(backdropConstants_.Get(), 0, D3D11_MAP_WRITE_DISCARD, 0, &mapped))) {
    auto* constants = reinterpret_cast<BackdropConstants*>(mapped.pData);
    constants->time = std::chrono::duration<float>(std::chrono::steady_clock::now() - startedAt_).count();
    constants->width = static_cast<float>(width_);
    constants->height = static_cast<float>(height_);
    constants->cameraYaw = camera.yaw;
    constants->voidBase = tokens::kVoidBase;
    constants->voidSecondary = tokens::kVoidSecondary;
    constants->nebulaCore = tokens::kNebulaCore;
    constants->nebulaRift = tokens::kNebulaRift;
    constants->starCore = tokens::kStarCore;
    d3dContext_->Unmap(backdropConstants_.Get(), 0);
  }

  D3D11_VIEWPORT viewport{};
  viewport.Width = static_cast<float>(width_);
  viewport.Height = static_cast<float>(height_);
  viewport.MinDepth = 0.0f;
  viewport.MaxDepth = 1.0f;
  d3dContext_->RSSetViewports(1, &viewport);
  ID3D11RenderTargetView* targets[] = {backBufferRtv_.Get()};
  d3dContext_->OMSetRenderTargets(1, targets, nullptr);
  d3dContext_->IASetInputLayout(nullptr);
  d3dContext_->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  d3dContext_->VSSetShader(backdropVertexShader_.Get(), nullptr, 0);
  d3dContext_->PSSetShader(backdropPixelShader_.Get(), nullptr, 0);
  ID3D11Buffer* constants[] = {backdropConstants_.Get()};
  d3dContext_->PSSetConstantBuffers(0, 1, constants);
  d3dContext_->Draw(3, 0);
}

void D3D11GalaxyRenderer::renderGalaxyObjects(const GalaxyScene& scene, const CameraState& camera) {
  if (!sceneVertexBuffer_ || !sceneVertexShader_ || !scenePixelShader_ || !sceneInputLayout_) {
    return;
  }

  std::vector<SceneVertex> vertices;
  vertices.reserve(1024);

  const auto findPlanet = [&](const std::string& id) -> const PlanetNode* {
    auto it = std::find_if(scene.planets.begin(), scene.planets.end(), [&](const PlanetNode& planet) {
      return planet.id == id;
    });
    return it == scene.planets.end() ? nullptr : &(*it);
  };

  for (const auto& lane : scene.hyperlanes) {
    const PlanetNode* from = findPlanet(lane.fromPlanetId);
    const PlanetNode* to = findPlanet(lane.toPlanetId);
    if (!from || !to) {
      continue;
    }
    const ProjectedPoint a = project(from->position, camera);
    const ProjectedPoint b = project(to->position, camera);
    if (!a.visible || !b.visible) {
      continue;
    }
    const bool active = lane.status == PlanetStatus::Active;
    const Color color = active ? tokens::kHyperlaneActive : alpha(tokens::kHyperlaneIdle, 0.72f);
    appendLineQuad(vertices, a.point, b.point, active ? 6.5f : 3.8f, color, active ? tokens::kAccentPrimary : tokens::kOrbitRing, static_cast<float>(lane.id.length()) * 0.031f, active ? 1.0f : 0.24f);
  }

  std::vector<size_t> planetOrder(scene.planets.size());
  std::iota(planetOrder.begin(), planetOrder.end(), 0);
  std::sort(planetOrder.begin(), planetOrder.end(), [&](size_t lhs, size_t rhs) {
    return project(scene.planets[lhs].position, camera).depth > project(scene.planets[rhs].position, camera).depth;
  });

  for (const size_t index : planetOrder) {
    const PlanetNode& planet = scene.planets[index];
    const ProjectedPoint p = project(planet.position, camera);
    if (!p.visible) {
      continue;
    }
    const float radius = std::clamp(planet.radius * p.scale, 18.0f, 68.0f);
    const bool selected = scene.selection && scene.selection->isPlanet && scene.selection->entityId == planet.id;
    appendQuad(vertices, p.point, radius * 1.62f, radius * 1.62f, planet.albedo, planet.glow, 0.0f, static_cast<float>(index) * 0.117f, selected ? 1.0f : 0.72f);
  }

  for (const auto& probe : scene.probes) {
    const ProjectedPoint p = project(probe.position, camera);
    if (!p.visible) {
      continue;
    }
    const Color color = probe.runtime == AgentRuntime::Codex ? tokens::kAccentPrimary : tokens::kAccentSecondary;
    appendQuad(vertices, p.point, 22.0f, 22.0f, color, tokens::kProbeTrail, 1.0f, static_cast<float>(probe.id.length()) * 0.041f, 1.0f);
  }

  if (vertices.empty()) {
    return;
  }
  if (vertices.size() > 8192) {
    vertices.resize(8192);
  }

  D3D11_MAPPED_SUBRESOURCE mapped{};
  if (FAILED(d3dContext_->Map(sceneVertexBuffer_.Get(), 0, D3D11_MAP_WRITE_DISCARD, 0, &mapped))) {
    return;
  }
  std::memcpy(mapped.pData, vertices.data(), vertices.size() * sizeof(SceneVertex));
  d3dContext_->Unmap(sceneVertexBuffer_.Get(), 0);

  D3D11_VIEWPORT viewport{};
  viewport.Width = static_cast<float>(width_);
  viewport.Height = static_cast<float>(height_);
  viewport.MinDepth = 0.0f;
  viewport.MaxDepth = 1.0f;
  d3dContext_->RSSetViewports(1, &viewport);
  ID3D11RenderTargetView* targets[] = {backBufferRtv_.Get()};
  d3dContext_->OMSetRenderTargets(1, targets, nullptr);
  float blendFactor[] = {0.0f, 0.0f, 0.0f, 0.0f};
  d3dContext_->OMSetBlendState(sceneBlendState_.Get(), blendFactor, 0xffffffff);
  d3dContext_->IASetInputLayout(sceneInputLayout_.Get());
  d3dContext_->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  UINT stride = sizeof(SceneVertex);
  UINT offset = 0;
  ID3D11Buffer* buffers[] = {sceneVertexBuffer_.Get()};
  d3dContext_->IASetVertexBuffers(0, 1, buffers, &stride, &offset);
  d3dContext_->VSSetShader(sceneVertexShader_.Get(), nullptr, 0);
  d3dContext_->PSSetShader(scenePixelShader_.Get(), nullptr, 0);
  ID3D11Buffer* constants[] = {backdropConstants_.Get()};
  d3dContext_->VSSetConstantBuffers(0, 1, constants);
  d3dContext_->PSSetConstantBuffers(0, 1, constants);
  d3dContext_->Draw(static_cast<UINT>(vertices.size()), 0);
  d3dContext_->OMSetBlendState(nullptr, blendFactor, 0xffffffff);
}

void D3D11GalaxyRenderer::drawStarfield() {
  auto dimBrush = brush(alpha(tokens::kTextSecondary, 0.26f));
  auto brightBrush = brush(alpha(tokens::kTextPrimary, 0.62f));
  auto gridBrush = brush(alpha(tokens::kAccentPrimary, 0.055f));
  const float fieldHeight = std::max(1.0f, static_cast<float>(height_) - kConsoleHeight);
  const float spacing = 72.0f;
  for (float x = std::fmod(static_cast<float>(width_) * 0.5f, spacing); x < static_cast<float>(width_); x += spacing) {
    d2dTarget_->DrawLine(D2D1::Point2F(x, 0.0f), D2D1::Point2F(x, fieldHeight), gridBrush.Get(), 0.8f);
  }
  for (float y = std::fmod(fieldHeight * 0.5f, spacing); y < fieldHeight; y += spacing) {
    d2dTarget_->DrawLine(D2D1::Point2F(0.0f, y), D2D1::Point2F(static_cast<float>(width_), y), gridBrush.Get(), 0.8f);
  }
  for (int i = 0; i < 120; ++i) {
    const float x = std::fmod(static_cast<float>(i * 211 + 37), static_cast<float>(std::max(1, width_)));
    const float y = std::fmod(static_cast<float>(i * 131 + 19), fieldHeight);
    const float radius = (i % 19 == 0) ? 1.6f : 0.7f;
    d2dTarget_->FillEllipse(ellipseAt(D2D1::Point2F(x, y), radius, radius), (i % 13 == 0 ? brightBrush.Get() : dimBrush.Get()));
  }
}

void D3D11GalaxyRenderer::drawHyperlanes(const GalaxyScene& scene, const CameraState& camera, int& drawCalls) {
  const float time = std::chrono::duration<float>(std::chrono::steady_clock::now() - startedAt_).count();
  for (const auto& lane : scene.hyperlanes) {
    const auto find = [&](const std::string& id) -> const PlanetNode* {
      auto it = std::find_if(scene.planets.begin(), scene.planets.end(), [&](const PlanetNode& planet) {
        return planet.id == id;
      });
      return it == scene.planets.end() ? nullptr : &(*it);
    };
    const PlanetNode* from = find(lane.fromPlanetId);
    const PlanetNode* to = find(lane.toPlanetId);
    if (!from || !to) {
      continue;
    }
    const ProjectedPoint a = project(from->position, camera);
    const ProjectedPoint b = project(to->position, camera);
    if (!a.visible || !b.visible) {
      continue;
    }
    const Color laneColor = lane.status == PlanetStatus::Active ? tokens::kHyperlaneActive : tokens::kHyperlaneIdle;
    const float seed = static_cast<float>(lane.id.length()) * 0.41f;
    const float pulse = 0.5f + 0.5f * std::sin(time * (lane.status == PlanetStatus::Active ? 4.8f : 1.7f) + seed);
    auto laneBrush = brush(laneColor);
    auto bloomBrush = brush(alpha(laneColor, (lane.status == PlanetStatus::Active ? 0.20f : 0.08f) + pulse * 0.10f));
    const float width = (lane.status == PlanetStatus::Active ? 2.2f : 1.1f) + pulse * (lane.status == PlanetStatus::Active ? 1.6f : 0.5f);
    d2dTarget_->DrawLine(a.point, b.point, bloomBrush.Get(), width + 5.5f);
    d2dTarget_->DrawLine(a.point, b.point, laneBrush.Get(), width);
    const float travel = std::fmod(time * (lane.status == PlanetStatus::Active ? 0.66f : 0.18f) + seed, 1.0f);
    const D2D1_POINT_2F packet = D2D1::Point2F(a.point.x + (b.point.x - a.point.x) * travel, a.point.y + (b.point.y - a.point.y) * travel);
    d2dTarget_->FillEllipse(ellipseAt(packet, lane.status == PlanetStatus::Active ? 4.4f : 2.4f, lane.status == PlanetStatus::Active ? 4.4f : 2.4f), brush(alpha(laneColor, lane.status == PlanetStatus::Active ? 0.95f : 0.42f)).Get());
    ++drawCalls;
  }
}

void D3D11GalaxyRenderer::drawPlanets(const GalaxyScene& scene, const CameraState& camera, int& drawCalls) {
  std::vector<size_t> order(scene.planets.size());
  std::iota(order.begin(), order.end(), 0);
  std::sort(order.begin(), order.end(), [&](size_t lhs, size_t rhs) {
    return project(scene.planets[lhs].position, camera).depth > project(scene.planets[rhs].position, camera).depth;
  });

  for (const size_t index : order) {
    const PlanetNode& planet = scene.planets[index];
    const ProjectedPoint p = project(planet.position, camera);
    if (!p.visible) {
      continue;
    }

    const float radius = std::clamp(planet.radius * p.scale, 18.0f, 68.0f);
    const bool selected = scene.selection && scene.selection->isPlanet && scene.selection->entityId == planet.id;
    auto lineBrush = brush(statusColor(planet.status));

    d2dTarget_->DrawEllipse(ellipseAt(p.point, radius + 24.0f, radius + 10.0f), brush(alpha(tokens::kOrbitRing, selected ? 0.78f : 0.34f)).Get(), selected ? 2.2f : 1.0f);
    d2dTarget_->DrawEllipse(ellipseAt(p.point, radius + 37.0f, radius + 16.0f), brush(alpha(planet.glow, selected ? 0.34f : 0.12f)).Get(), selected ? 1.4f : 0.8f);
    d2dTarget_->DrawEllipse(ellipseAt(p.point, radius + 2.0f, radius + 2.0f), lineBrush.Get(), selected ? 3.0f : 1.1f);
    if (selected) {
      d2dTarget_->DrawEllipse(ellipseAt(p.point, radius + 11.0f, radius + 11.0f), brush(tokens::kSelectionRing).Get(), 2.2f);
      d2dTarget_->DrawLine(D2D1::Point2F(p.point.x - radius - 24.0f, p.point.y), D2D1::Point2F(p.point.x - radius - 7.0f, p.point.y), brush(tokens::kSelectionRing).Get(), 2.0f);
      d2dTarget_->DrawLine(D2D1::Point2F(p.point.x + radius + 7.0f, p.point.y), D2D1::Point2F(p.point.x + radius + 24.0f, p.point.y), brush(tokens::kSelectionRing).Get(), 2.0f);
    }

    const float labelWidth = std::max(128.0f, radius * 3.2f);
    const D2D1_ROUNDED_RECT labelPlate = D2D1::RoundedRect(
        D2D1::RectF(p.point.x - labelWidth * 0.5f, p.point.y + radius + 11.0f, p.point.x + labelWidth * 0.5f, p.point.y + radius + 57.0f),
        7.0f,
        7.0f);
    d2dTarget_->FillRoundedRectangle(labelPlate, brush(tokens::kLabelPlate).Get());
    d2dTarget_->DrawRoundedRectangle(labelPlate, brush(alpha(planet.glow, 0.32f)).Get(), 1.0f);
    drawText(
        planet.name,
        D2D1::RectF(p.point.x - labelWidth * 0.5f, p.point.y + radius + 12.0f, p.point.x + labelWidth * 0.5f, p.point.y + radius + 38.0f),
        labelFormat_.Get(),
        tokens::kTextPrimary);
    drawText(
        toString(planet.status),
        D2D1::RectF(p.point.x - labelWidth * 0.5f, p.point.y + radius + 34.0f, p.point.x + labelWidth * 0.5f, p.point.y + radius + 55.0f),
        labelSmallFormat_.Get(),
        statusColor(planet.status));
    drawCalls += 14;
  }
}

void D3D11GalaxyRenderer::drawProbes(const GalaxyScene& scene, const CameraState& camera, int& drawCalls) {
  for (const auto& probe : scene.probes) {
    const ProjectedPoint p = project(probe.position, camera);
    if (!p.visible) {
      continue;
    }
    const float radius = probe.runtime == AgentRuntime::Codex ? 6.0f : 7.0f;
    const Color probeColor = probe.runtime == AgentRuntime::Codex ? tokens::kAccentPrimary : tokens::kAccentSecondary;
    auto probeBrush = radialBrush(p.point, radius * 2.0f, radius * 2.0f, shade(probeColor, 1.3f), alpha(probeColor, 0.0f));
    auto coreBrush = brush(probeColor);
    auto trailBrush = brush(tokens::kProbeTrail);
    if (probe.routeState == ProbeRouteState::InTransit) {
      const ProjectedPoint end = project(probe.routeEnd, camera);
      if (end.visible) {
        d2dTarget_->DrawLine(p.point, end.point, trailBrush.Get(), 1.8f);
        ++drawCalls;
      }
    }
    d2dTarget_->FillEllipse(ellipseAt(p.point, radius * 2.4f, radius * 2.4f), probeBrush.Get());
    d2dTarget_->DrawLine(D2D1::Point2F(p.point.x - radius * 1.8f, p.point.y), D2D1::Point2F(p.point.x, p.point.y - radius * 1.8f), trailBrush.Get(), 1.6f);
    d2dTarget_->DrawLine(D2D1::Point2F(p.point.x, p.point.y - radius * 1.8f), D2D1::Point2F(p.point.x + radius * 1.8f, p.point.y), trailBrush.Get(), 1.6f);
    d2dTarget_->DrawLine(D2D1::Point2F(p.point.x + radius * 1.8f, p.point.y), D2D1::Point2F(p.point.x, p.point.y + radius * 1.8f), trailBrush.Get(), 1.6f);
    d2dTarget_->DrawLine(D2D1::Point2F(p.point.x, p.point.y + radius * 1.8f), D2D1::Point2F(p.point.x - radius * 1.8f, p.point.y), trailBrush.Get(), 1.6f);
    d2dTarget_->FillEllipse(ellipseAt(p.point, radius * 0.72f, radius * 0.72f), coreBrush.Get());
    drawText(
        probe.id,
        D2D1::RectF(p.point.x - 86.0f, p.point.y - 34.0f, p.point.x + 86.0f, p.point.y - 12.0f),
        labelSmallFormat_.Get(),
        tokens::kTextPrimary);
    if (!probe.invokedSkills.empty()) {
      drawText(
          "skills " + std::to_string(probe.invokedSkills.size()),
          D2D1::RectF(p.point.x - 50.0f, p.point.y + 12.0f, p.point.x + 50.0f, p.point.y + 34.0f),
          labelSmallFormat_.Get(),
          tokens::kAccentPrimary);
    }
    drawCalls += 4;
  }
}

void D3D11GalaxyRenderer::drawConsole(const GalaxyScene& scene, const GalaxyHudState& hud, int& drawCalls) {
  const float top = static_cast<float>(height_) - kConsoleHeight;
  auto panel = linearBrush(D2D1::Point2F(0.0f, top), D2D1::Point2F(0.0f, static_cast<float>(height_)), tokens::kPanelGlassTop, tokens::kPanelGlassBottom);
  auto raised = brush(tokens::kPanelRaised);
  auto border = brush(tokens::kPanelBorder);
  d2dTarget_->FillRectangle(D2D1::RectF(0.0f, top, static_cast<float>(width_), static_cast<float>(height_)), panel.Get());
  d2dTarget_->DrawLine(D2D1::Point2F(0.0f, top), D2D1::Point2F(static_cast<float>(width_), top), brush(tokens::kPanelHotline).Get(), 2.0f);
  for (int i = 0; i < 18; ++i) {
    const float x = static_cast<float>(i) * 112.0f - 180.0f;
    d2dTarget_->DrawLine(D2D1::Point2F(x, top), D2D1::Point2F(x + 96.0f, static_cast<float>(height_)), brush(alpha(tokens::kAccentPrimary, 0.035f)).Get(), 1.0f);
  }

  const PlanetNode* selected = nullptr;
  if (scene.selection && scene.selection->isPlanet) {
    auto it = std::find_if(scene.planets.begin(), scene.planets.end(), [&](const PlanetNode& planet) {
      return planet.id == scene.selection->entityId;
    });
    if (it != scene.planets.end()) {
      selected = &(*it);
    }
  }

  const float portraitLeft = 22.0f;
  const float portraitTop = top + 22.0f;
  const float portraitSize = 126.0f;
  const D2D1_ROUNDED_RECT portraitRect = D2D1::RoundedRect(D2D1::RectF(portraitLeft, portraitTop, portraitLeft + portraitSize, portraitTop + portraitSize), 8.0f, 8.0f);
  d2dTarget_->FillRoundedRectangle(portraitRect, raised.Get());
  d2dTarget_->DrawRoundedRectangle(portraitRect, border.Get(), 1.6f);

  if (selected) {
    auto glow = brush(alpha(selected->glow, 0.22f));
    auto body = brush(selected->albedo);
    const D2D1_POINT_2F center = D2D1::Point2F(portraitLeft + portraitSize * 0.5f, portraitTop + portraitSize * 0.5f);
    d2dTarget_->FillEllipse(ellipseAt(center, 48.0f, 48.0f), glow.Get());
    d2dTarget_->FillEllipse(ellipseAt(center, 34.0f, 34.0f), body.Get());
    d2dTarget_->DrawEllipse(ellipseAt(center, 42.0f, 42.0f), brush(statusColor(selected->status)).Get(), 2.2f);
    drawText(selected->name, D2D1::RectF(166.0f, top + 25.0f, 430.0f, top + 56.0f), hudTitleFormat_.Get(), tokens::kTextPrimary);
    drawText(toString(selected->type), D2D1::RectF(168.0f, top + 61.0f, 430.0f, top + 84.0f), hudBodyFormat_.Get(), tokens::kTextSecondary);
    drawText("Status: " + std::string(toString(selected->status)), D2D1::RectF(168.0f, top + 90.0f, 430.0f, top + 114.0f), hudBodyFormat_.Get(), statusColor(selected->status));
    drawText("Missions: " + std::to_string(selected->activeMissionIds.size()), D2D1::RectF(168.0f, top + 118.0f, 430.0f, top + 142.0f), hudBodyFormat_.Get(), tokens::kTextPrimary);
  } else {
    drawText("No Selection", D2D1::RectF(166.0f, top + 34.0f, 430.0f, top + 66.0f), hudTitleFormat_.Get(), tokens::kTextPrimary);
  }

  const float gridLeft = std::max(440.0f, static_cast<float>(width_) * 0.38f);
  const float slot = 54.0f;
  const float gap = 10.0f;
  drawText("COMMANDS", D2D1::RectF(gridLeft, top + 15.0f, gridLeft + 210.0f, top + 38.0f), hudBodyFormat_.Get(), tokens::kTextSecondary);
  for (int row = 0; row < 3; ++row) {
    for (int col = 0; col < 3; ++col) {
      const int commandIndex = row * 3 + col;
      const float left = gridLeft + col * (slot + gap);
      const float tileTop = top + 48.0f + row * (slot + gap);
      const bool enabled = selected && commandIndex < static_cast<int>(selected->commands.size()) && selected->commands[commandIndex].enabled;
      const D2D1_ROUNDED_RECT commandRect = D2D1::RoundedRect(D2D1::RectF(left, tileTop, left + slot, tileTop + slot), 7.0f, 7.0f);
      d2dTarget_->FillRoundedRectangle(
          commandRect,
          brush(enabled ? tokens::kCommandSlot : tokens::kCommandDisabled).Get());
      d2dTarget_->DrawRoundedRectangle(commandRect, enabled ? brush(alpha(tokens::kAccentPrimary, 0.56f)).Get() : border.Get(), 1.2f);
      if (enabled) {
        d2dTarget_->DrawLine(D2D1::Point2F(left + 8.0f, tileTop + slot - 8.0f), D2D1::Point2F(left + slot - 8.0f, tileTop + slot - 8.0f), brush(alpha(tokens::kAccentPrimary, 0.32f)).Get(), 1.0f);
      }
      if (selected && commandIndex < static_cast<int>(selected->commands.size())) {
        const PlanetCommand& command = selected->commands[commandIndex];
        drawText(command.label, D2D1::RectF(left + 4.0f, tileTop + 15.0f, left + slot - 4.0f, tileTop + 38.0f), labelSmallFormat_.Get(), enabled ? tokens::kTextPrimary : tokens::kTextSecondary);
        const char hotkey = static_cast<char>('1' + commandIndex);
        drawText(std::string(1, hotkey), D2D1::RectF(left + 4.0f, tileTop + 2.0f, left + 18.0f, tileTop + 18.0f), labelSmallFormat_.Get(), tokens::kAccentPrimary);
      }
    }
  }

  const float logLeft = std::min(static_cast<float>(width_) - 390.0f, gridLeft + 230.0f);
  if (logLeft > gridLeft + 180.0f) {
    drawText("MISSION STREAM", D2D1::RectF(logLeft, top + 15.0f, static_cast<float>(width_) - 24.0f, top + 38.0f), hudBodyFormat_.Get(), tokens::kTextSecondary);
    int line = 0;
    for (auto it = hud.logs.rbegin(); it != hud.logs.rend() && line < 7; ++it, ++line) {
      drawText(*it, D2D1::RectF(logLeft, top + 48.0f + line * 21.0f, static_cast<float>(width_) - 24.0f, top + 70.0f + line * 21.0f), hudMonoFormat_.Get(), line == 0 ? tokens::kTextPrimary : tokens::kTextSecondary);
    }
  }

  drawText(hud.statusLine, D2D1::RectF(22.0f, top + 174.0f, static_cast<float>(width_) - 24.0f, top + 204.0f), hudBodyFormat_.Get(), tokens::kAccentPrimary);
  drawCalls += 28;
}

void D3D11GalaxyRenderer::drawRuntimeOverlay(const GalaxyHudState& hud, int& drawCalls) {
  const float right = static_cast<float>(width_) - 22.0f;
  const float top = 18.0f;
  const float width = 365.0f;
  d2dTarget_->FillRectangle(D2D1::RectF(right - width, top, right, top + 104.0f), brush(alpha(tokens::kPanelBase, 0.72f)).Get());
  d2dTarget_->DrawRectangle(D2D1::RectF(right - width, top, right, top + 104.0f), brush(alpha(tokens::kPanelBorder, 0.58f)).Get(), 1.0f);
  drawText("NATIVE GALAXY COMMAND", D2D1::RectF(right - width + 14.0f, top + 10.0f, right - 12.0f, top + 34.0f), hudBodyFormat_.Get(), tokens::kTextPrimary);
  int line = 0;
  for (const std::string& runtime : hud.runtimeLines) {
    drawText(runtime, D2D1::RectF(right - width + 14.0f, top + 38.0f + line * 19.0f, right - 12.0f, top + 60.0f + line * 19.0f), hudMonoFormat_.Get(), tokens::kTextSecondary);
    ++line;
  }
  std::ostringstream stats;
  stats << "planets " << hud.stats.planetCount << "  probes " << hud.stats.probeCount << "  draws " << hud.stats.drawCalls;
  drawText(stats.str(), D2D1::RectF(right - width + 14.0f, top + 80.0f, right - 12.0f, top + 100.0f), hudMonoFormat_.Get(), tokens::kAccentPrimary);
  drawCalls += 5;
}

void D3D11GalaxyRenderer::drawText(const std::string& text, const D2D1_RECT_F& rect, IDWriteTextFormat* format, const Color& color) {
  if (!format || text.empty()) {
    return;
  }
  const std::wstring value = wide(text);
  auto textBrush = brush(color);
  d2dTarget_->DrawTextW(value.c_str(), static_cast<UINT32>(value.size()), format, rect, textBrush.Get(), D2D1_DRAW_TEXT_OPTIONS_CLIP);
}

Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> D3D11GalaxyRenderer::brush(const Color& color) {
  Microsoft::WRL::ComPtr<ID2D1SolidColorBrush> out;
  d2dTarget_->CreateSolidColorBrush(D2D1::ColorF(color.r, color.g, color.b, color.a), &out);
  return out;
}

Microsoft::WRL::ComPtr<ID2D1LinearGradientBrush> D3D11GalaxyRenderer::linearBrush(
    const D2D1_POINT_2F& start,
    const D2D1_POINT_2F& end,
    Color top,
    Color bottom) {
  std::array<D2D1_GRADIENT_STOP, 2> stops = {
      D2D1_GRADIENT_STOP{0.0f, D2D1::ColorF(top.r, top.g, top.b, top.a)},
      D2D1_GRADIENT_STOP{1.0f, D2D1::ColorF(bottom.r, bottom.g, bottom.b, bottom.a)},
  };
  Microsoft::WRL::ComPtr<ID2D1GradientStopCollection> stopCollection;
  d2dTarget_->CreateGradientStopCollection(stops.data(), static_cast<UINT32>(stops.size()), &stopCollection);
  Microsoft::WRL::ComPtr<ID2D1LinearGradientBrush> out;
  d2dTarget_->CreateLinearGradientBrush(D2D1::LinearGradientBrushProperties(start, end), stopCollection.Get(), &out);
  return out;
}

Microsoft::WRL::ComPtr<ID2D1RadialGradientBrush> D3D11GalaxyRenderer::radialBrush(
    const D2D1_POINT_2F& center,
    float radiusX,
    float radiusY,
    Color inner,
    Color outer) {
  std::array<D2D1_GRADIENT_STOP, 3> stops = {
      D2D1_GRADIENT_STOP{0.0f, D2D1::ColorF(inner.r, inner.g, inner.b, inner.a)},
      D2D1_GRADIENT_STOP{0.58f, D2D1::ColorF(inner.r, inner.g, inner.b, inner.a * 0.62f)},
      D2D1_GRADIENT_STOP{1.0f, D2D1::ColorF(outer.r, outer.g, outer.b, outer.a)},
  };
  Microsoft::WRL::ComPtr<ID2D1GradientStopCollection> stopCollection;
  d2dTarget_->CreateGradientStopCollection(stops.data(), static_cast<UINT32>(stops.size()), &stopCollection);
  Microsoft::WRL::ComPtr<ID2D1RadialGradientBrush> out;
  d2dTarget_->CreateRadialGradientBrush(
      D2D1::RadialGradientBrushProperties(center, D2D1::Point2F(0.0f, 0.0f), radiusX, radiusY),
      stopCollection.Get(),
      &out);
  return out;
}

}  // namespace agentcraft
