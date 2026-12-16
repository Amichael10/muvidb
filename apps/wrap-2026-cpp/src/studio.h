// Adapted from code-to-video-cpp Style #176 studio.h with OpenMP parallelism,
// Windows binary stdout support, and PPM texture-mapped 3D plaque shading.
#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <string>
#include <utility>
#include <vector>

#ifdef _OPENMP
#include <omp.h>
#endif

using std::max;
using std::min;
using std::vector;

constexpr float pi = 3.14159265359f, tau = 2.f * pi;

inline float sq(float t) { return t * t; }
inline float cube(float t) { return t * t * t; }
inline float sat(float t) { return min(1.f, max(0.f, t)); }
inline float fract(float t) { return t - floorf(t); }
inline float curve(float t) {
  t = sat(t);
  return t * t * (3.f - 2.f * t);
}
inline float ease(float a, float b, float t) { return curve((t - a) / (b - a)); }
inline float step_lin(float a, float b, float t) { return sat((t - a) / (b - a)); }
inline float easeOutCubic(float a, float b, float t) {
  float x = 1.f - sat((t - a) / (b - a));
  return 1.f - x * x * x;
}

inline uint32_t hashInt(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  return x ^ (x >> 16);
}
inline float randf(int n) { return (hashInt((uint32_t)n) >> 8) * (1.f / 16777216.f); }
inline float randf(int x, int y) { return randf((int)((uint32_t)x + 0x1894bfdu * (uint32_t)y)); }
inline float signedf(int n) { return randf(n) * 2.f - 1.f; }
inline float signedf(int x, int y) { return randf(x, y) * 2.f - 1.f; }
template <class T>
inline T mix(T a, T b, float t) {
  return a + (b - a) * t;
}
inline float noise(float x, float y) {
  int ix = (int)floorf(x), iy = (int)floorf(y);
  float u = curve(x - ix), v = curve(y - iy);
  return mix(mix(signedf(ix, iy), signedf(ix + 1, iy), u),
             mix(signedf(ix, iy + 1), signedf(ix + 1, iy + 1), u), v);
}

struct V {
  float x = 0, y = 0, z = 0;
  constexpr V() = default;
  constexpr V(float n) : x(n), y(n), z(n) {}
  constexpr V(float X, float Y, float Z) : x(X), y(Y), z(Z) {}
  V operator-() const { return {-x, -y, -z}; }
  V operator+(V v) const { return {x + v.x, y + v.y, z + v.z}; }
  V operator-(V v) const { return {x - v.x, y - v.y, z - v.z}; }
  V operator*(float a) const { return {x * a, y * a, z * a}; }
  V operator*(V v) const { return {x * v.x, y * v.y, z * v.z}; }
  V operator/(float a) const { return (*this) * (1.f / a); }
  V &operator+=(V v) { return *this = *this + v; }
  V &operator-=(V v) { return *this = *this - v; }
  V &operator*=(float a) { return *this = *this * a; }
  V &operator*=(V v) { return *this = *this * v; }
};
inline V operator*(float a, V v) { return v * a; }
constexpr V X = {1, 0, 0}, Y = {0, 1, 0}, Z = {0, 0, 1}, O = {0, 0, 0};

inline V rgb(unsigned x) { return V((float)((x >> 16) & 255), (float)((x >> 8) & 255), (float)(x & 255)) / 255.f; }
inline V pos(V c) { return {max(c.x, 0.f), max(c.y, 0.f), max(c.z, 0.f)}; }
inline V saturate(V c) { return {sat(c.x), sat(c.y), sat(c.z)}; }
inline float lum(V c) { return .252f * c.x + .64f * c.y + .108f * c.z; }
inline float dot(V a, V b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V cross(V a, V b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }
inline float len2(V v) { return dot(v, v); }
inline float len(V v) { return sqrtf(len2(v)); }
inline V unit(V v) { return v * (1.f / sqrtf(max(1e-20f, len2(v)))); }
inline V orthogonal(V v) { return unit(cross(v, fabsf(v.y) > .91f ? X : Y)); }
inline V rotate(V v, V axis, float a) {
  float s = sinf(a), c = cosf(a);
  return v * c + cross(axis, v) * s + axis * (dot(axis, v) * (1.f - c));
}
inline V reflect(V v, V n) { return v - 2.f * dot(v, n) * n; }

struct Basis {
  V p, x = X, y = Y, z = Z;
  V dir(V v) const { return x * v.x + y * v.y + z * v.z; }
  V at(V v) const { return p + dir(v); }
  V at(float a = 0, float b = 0, float c = 0) const { return p + x * a + y * b + z * c; }
  Basis shift(V v) const { return {at(v), x, y, z}; }
  Basis turn(V axis, float a) const { return {p, rotate(x, axis, a), rotate(y, axis, a), rotate(z, axis, a)}; }
  Basis yaw(float a) const { return turn(y, a); }
  Basis roll(float a) const { return turn(z, a); }
  Basis pitch(float a) const { return turn(x, a); }
  Basis local(Basis b) const { return {at(b.p), dir(b.x), dir(b.y), dir(b.z)}; }
  V inv(V v) const {
    v -= p;
    return {dot(x, v), dot(y, v), dot(z, v)};
  }
};

struct Texture {
  int w = 0, h = 0;
  vector<V> pixels;
  bool loadPPM(const std::string &path) {
    FILE *f = std::fopen(path.c_str(), "rb");
    if (!f) return false;
    char magic[4] = {};
    if (std::fscanf(f, "%3s", magic) != 1 || std::strcmp(magic, "P6") != 0) {
      std::fclose(f);
      return false;
    }
    auto skipComments = [&]() {
      int c;
      while ((c = std::fgetc(f)) != EOF) {
        if (c == '#') {
          while ((c = std::fgetc(f)) != EOF && c != '\n') {}
        } else if (c > ' ') {
          std::ungetc(c, f);
          break;
        }
      }
    };
    int maxv = 255;
    skipComments();
    if (std::fscanf(f, "%d", &w) != 1) { std::fclose(f); return false; }
    skipComments();
    if (std::fscanf(f, "%d", &h) != 1) { std::fclose(f); return false; }
    skipComments();
    if (std::fscanf(f, "%d", &maxv) != 1) { std::fclose(f); return false; }
    std::fgetc(f); // single whitespace byte after maxv
    vector<unsigned char> raw((size_t)w * (size_t)h * 3);
    size_t got = std::fread(raw.data(), 1, raw.size(), f);
    std::fclose(f);
    if (got != raw.size()) return false;
    pixels.resize((size_t)w * (size_t)h);
    float inv = 1.f / float(maxv);
    for (size_t i = 0; i < pixels.size(); i++) {
      pixels[i] = V(raw[3 * i] * inv, raw[3 * i + 1] * inv, raw[3 * i + 2] * inv);
    }
    return true;
  }
  V sample(float u, float v) const {
    if (w <= 0 || h <= 0) return V(1, 0, 1);
    float x = sat(u) * float(w - 1);
    float y = (1.f - sat(v)) * float(h - 1);
    int x0 = (int)floorf(x), y0 = (int)floorf(y);
    int x1 = min(w - 1, x0 + 1), y1 = min(h - 1, y0 + 1);
    float fx = x - x0, fy = y - y0;
    const V &c00 = pixels[(size_t)y0 * w + x0];
    const V &c10 = pixels[(size_t)y0 * w + x1];
    const V &c01 = pixels[(size_t)y1 * w + x0];
    const V &c11 = pixels[(size_t)y1 * w + x1];
    return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
  }
};

struct PlaqueMap {
  V origin; // bottom-left corner of the textured quad in world space
  V uAxis;  // unit right vector * (1 / width)
  V vAxis;  // unit up vector * (1 / height)
  int texId = -1;
};

struct Ink {
  V color;
  int mat = 0;
  int plaqueId = -1;
  Ink() : color(.5f), mat(0), plaqueId(-1) {}
  Ink(V c, int m = 0, int pId = -1) : color(c), mat(m), plaqueId(pId) {}
  Ink(unsigned hex, int m = 0, int pId = -1) : color(rgb(hex)), mat(m), plaqueId(pId) {}
  Ink operator*(float t) const { return {color * t, mat, plaqueId}; }
};

struct Face {
  V p, q, r;
  V n, l, k;
  Ink ink;
  bool smooth;
};

struct Scene {
  vector<Face> tris;
  vector<PlaqueMap> plaques;
  Scene() { tris.reserve(80000); }
  void tri(V a, V b, V c, Ink ink) {
    V n = unit(cross(b - a, c - a));
    tris.push_back({a, b, c, n, O, O, ink, false});
  }
  void quad(V a, V b, V c, V d, Ink ink) {
    tri(a, b, c, ink);
    tri(c, d, a, ink);
  }
  void stri(V a, V b, V c, V n, V l, V k, Ink ink) {
    tris.push_back({a, b, c, n, l, k, ink, true});
  }
  void squad(V a, V b, V c, V d, V n, V l, V k, V m, Ink ink) {
    stri(a, b, c, n, l, k, ink);
    stri(c, d, a, k, m, n, ink);
  }
  void block(V p, V u, V v, V w, Ink ink) {
    V a = p - u - v, b = p + u - v, c = p + u + v, d = p - u + v;
    quad(a + w, b + w, c + w, d + w, ink);
    quad(a - w, d - w, c - w, b - w, ink);
    quad(a - w, b - w, b + w, a + w, ink);
    quad(b - w, c - w, c + w, b + w, ink);
    quad(c - w, d - w, d + w, c + w, ink);
    quad(d - w, a - w, a + w, d + w, ink);
  }
  void box(V p, V dim, Ink ink) { block(p, X * (dim.x * .5f), Y * (dim.y * .5f), Z * (dim.z * .5f), ink); }
  void box(const Basis &b, V p, V dim, Ink ink) {
    block(b.at(p), b.x * (dim.x * .5f), b.y * (dim.y * .5f), b.z * (dim.z * .5f), ink);
  }
  void beam(V a, V b, float w, float h, Ink ink, V guide = Y) {
    V axis = unit(b - a), u = cross(axis, guide);
    if (len2(u) < .001f) u = orthogonal(axis);
    else u = unit(u);
    block((a + b) * .5f, u * (w * .5f), cross(axis, u) * (h * .5f), (b - a) * .5f, ink);
  }
  void tube(V a, V b, float r, float s, Ink ink, int sides = 12, bool end = true, bool smooth = true) {
    V z = unit(b - a), u = orthogonal(z), v = cross(z, u);
    V norm = z * ((r - s) / max(.001f, len(b - a)));
    V m = u;
    for (int i = 1; i <= sides; i++) {
      float t = i * tau / sides;
      V n = i == sides ? u : u * cosf(t) + v * sinf(t);
      V p = a + m * r, q = a + n * r, h = b + n * s, k = b + m * s;
      if (smooth) squad(p, q, h, k, m + norm, n + norm, n + norm, m + norm, ink);
      else quad(p, q, h, k, ink);
      if (end) {
        tri(a, q, p, ink);
        tri(b, k, h, ink);
      }
      m = n;
    }
  }
  void rod(V a, V b, float r, Ink ink, int sides = 8, bool end = true) { tube(a, b, r, r, ink, sides, end); }
  void disc(V p, V n, float r, float h, Ink ink, int seg = 36) { rod(p - n * h * .5f, p + n * h * .5f, r, ink, seg); }
  void torus(V p, V x, V y, float R, float r, Ink ink, int n = 48, int m = 10, float a = 0, float b = tau) {
    V nrm = unit(cross(x, y));
    for (int i = 0; i < n; i++) {
      float u = mix(a, b, float(i) / n), v = mix(a, b, float(i + 1) / n);
      V A = x * cosf(u) + y * sinf(u), B = x * cosf(v) + y * sinf(v), e = p + A * R, f = p + B * R;
      V h = A, k = B;
      for (int j = 1; j <= m; j++) {
        float q = tau * j / m;
        V l = A * cosf(q) + nrm * sinf(q), t = B * cosf(q) + nrm * sinf(q);
        squad(e + h * r, f + k * r, f + t * r, e + l * r, h, k, t, l, ink);
        h = l;
        k = t;
      }
    }
  }

  // Add a 3D framed monolith plaque with front-facing UV texture mapping
  void addPlaque(const Basis &b, float w, float h, float depth, int texId, int matFace, Ink bodyInk, Ink trimInk, bool glowingTrim = false, Ink glowInk = Ink()) {
    // Solid slab body behind the face
    box(b, {0, 0, -depth * .5f}, {w + 0.08f, h + 0.08f, depth}, bodyInk);
    // Brass bevelled frame rails
    float fr = 0.045f;
    box(b, {0, h * .5f + fr * .5f, 0.01f}, {w + 0.14f, fr, depth + 0.04f}, glowingTrim ? glowInk : trimInk);
    box(b, {0, -h * .5f - fr * .5f, 0.01f}, {w + 0.14f, fr, depth + 0.04f}, glowingTrim ? glowInk : trimInk);
    box(b, {-w * .5f - fr * .5f, 0, 0.01f}, {fr, h + 0.14f, depth + 0.04f}, trimInk);
    box(b, {w * .5f + fr * .5f, 0, 0.01f}, {fr, h + 0.14f, depth + 0.04f}, trimInk);

    int pid = (int)plaques.size();
    V origin = b.at({-w * .5f, -h * .5f, 0.005f});
    plaques.push_back({origin, b.x / w, b.y / h, texId});

    V p0 = origin;
    V p1 = origin + b.x * w;
    V p2 = origin + b.x * w + b.y * h;
    V p3 = origin + b.y * h;
    Ink faceInk(V(1.f), matFace, pid);
    quad(p0, p1, p2, p3, faceInk);
  }
};

struct Camera {
  Basis b;
  float fov = 45, focus = 10;
  void look(V p, V aim, float horizontal = 45, float roll = 0) {
    V z = unit(aim - p);
    V x = rotate(unit(cross(z, Y)), z, roll);
    b = {p, x, cross(x, z), z};
    fov = horizontal;
    focus = len(aim - p);
  }
  float focal(int w) const { return (.5f * w) / tanf(fov * pi / 360.f); }
};

struct Sun {
  V dir = unit(V(0.45f, 0.72f, 0.52f)), target = O;
  float extent = 28.f;
  int resolution = 1400;
  float bias = .02f;
};

struct Raster {
  int w, h;
  vector<float> z;
  vector<int> ids;
  vector<V> normal;
  Basis light;
  float smul = 1, sbias = 0;
  int sw = 0;
  vector<float> shade;
  Camera cam;
  float focal = 1, ox = 0, oy = 0;
  Raster(int width, int height) : w(width), h(height), z(w * h), ids(w * h, -1), normal(w * h) {}

  template <bool shadow>
  void raster(V a, V b, V c, int index, V na, V nb, V nc, bool smooth) {
    const int width = shadow ? sw : w, height = shadow ? sw : h;
    float lx = min({a.x, b.x, c.x}), ly = min({a.y, b.y, c.y});
    float rx = max({a.x, b.x, c.x}), ry = max({a.y, b.y, c.y});
    if (lx >= width || ly >= height || rx < 0 || ry < 0) return;
    int x1 = max(0, (int)ceilf(lx)), x2 = min(width - 1, (int)floorf(rx));
    int y1 = max(0, (int)ceilf(ly)), y2 = min(height - 1, (int)floorf(ry));
    if (x2 < x1 || y2 < y1) return;
    float ax = b.x - a.x, ay = b.y - a.y, bx = c.x - a.x, by = c.y - a.y;
    float det = ax * by - ay * bx;
    if (fabsf(det) < 1e-9f) return;
    float inv = 1.f / det;
    float ux = by * inv, uy = -bx * inv, vx = -ay * inv, vy = ax * inv;
    float u0 = (x1 - a.x) * ux, v0 = (x1 - a.x) * vx;
    float dz1 = b.z - a.z, dz2 = c.z - a.z;
    float *depth = shadow ? shade.data() : z.data();
    V nn = na * a.z, dn = nb * b.z - nn, en = nc * c.z - nn;
    for (int y = y1; y <= y2; y++) {
      int i = y * width + x1;
      float ud = u0 + (y - a.y) * uy, vd = v0 + (y - a.y) * vy;
      for (int x = x1; x <= x2; x++, i++) {
        float u = ud + (x - x1) * ux, v = vd + (x - x1) * vx;
        if (min(min(v, u), 1.f - v - u) < -1e-5f) continue;
        float d = a.z + u * dz1 + v * dz2;
        if (depth[i] < d) {
          depth[i] = d;
          if constexpr (!shadow) {
            ids[i] = index;
            normal[i] = smooth ? (nn + dn * u + en * v) : na;
          }
        }
      }
    }
  }

  void draw(const Scene &s, Camera camera, Sun sun) {
    cam = camera;
    focal = cam.focal(w);
    light = {sun.target, orthogonal(sun.dir), O, sun.dir};
    light.y = cross(light.z, light.x);
    sw = sun.resolution;
    smul = sw / sun.extent;
    sbias = sun.bias;
    if (sw > 0) {
      shade.assign((size_t)sw * (size_t)sw, -1e6f);
      auto transform = [&](V p) {
        V l = light.inv(p);
        return V(l.x * smul + .5f * sw, l.y * smul + .5f * sw, l.z);
      };
      for (auto &f : s.tris) {
        raster<true>(transform(f.p), transform(f.q), transform(f.r), 0, O, O, O, false);
      }
    }
    auto transform = [&](V p) {
      float invz = 1.f / p.z;
      return V(.5f * (w - 1) + ox + focal * p.x * invz, .5f * (h - 1) + oy - focal * p.y * invz, invz);
    };
    constexpr float cut = .15f;
    for (int i = 0; i < int(s.tris.size()); i++) {
      const Face &f = s.tris[i];
      V a = cam.b.inv(f.p), b = cam.b.inv(f.q), c = cam.b.inv(f.r);
      if (max({a.z, b.z, c.z}) < cut) continue;
      if (min({a.z, b.z, c.z}) >= cut) {
        raster<false>(transform(a), transform(b), transform(c), i, f.n, f.l, f.k, f.smooth);
      } else {
        V out[6], ns[6], pts[] = {a, b, c}, n[] = {f.n, f.l, f.k};
        int k = 0;
        for (int j = 0; j < 3; j++) {
          int h = (j + 1) % 3;
          if (pts[j].z >= cut) {
            out[k] = transform(pts[j]);
            ns[k++] = n[j];
          }
          if ((pts[j].z >= cut) != (pts[h].z >= cut)) {
            float u = (cut - pts[j].z) / (pts[h].z - pts[j].z);
            out[k] = transform(mix(pts[j], pts[h], u));
            ns[k++] = mix(n[j], n[h], u);
          }
        }
        for (int j = 2; j < k; j++) {
          raster<false>(out[0], out[j - 1], out[j], i, ns[0], ns[j - 1], ns[j], f.smooth);
        }
      }
    }
  }

  float shadow(V p, float extra = 0) const {
    if (sw < 2) return 1.f;
    V l = light.inv(p);
    float x = l.x * smul + sw * .5f, y = l.y * smul + sw * .5f;
    if (x < 0 || x >= sw - 1 || y < 0 || y >= sw - 1) return 1.f;
    int i = int(x) + sw * int(y);
    const float *a = shade.data() + i;
    float s = l.z + sbias + extra;
    float value = mix(mix(float(a[0] < s), float(a[1] < s), x - int(x)),
                      mix(float(a[sw] < s), float(a[sw + 1] < s), x - int(x)), y - int(y));
    return mix(1.f, value, sat(min({x, y, sw - x - 1.f, sw - y - 1.f}) * .025f));
  }

  float contact(int i, float d, float extent = .45f) const {
    float radius = std::clamp(extent * focal / d, 3.f, 24.f);
    int x = i % w, y = i / w;
    if (min({x, y, w - 1 - x, h - 1 - y}) < int(radius)) return 0.f;
    int a = int(radius * .82f), b = int(radius * .36f);
    float l = d / focal;
    auto test = [&](int off, float t) {
      float n = z[i + off];
      float s = (d * n - 1.f) / (max(1e-7f, n) * l * t);
      return sat((s - .35f) * .66f) * sat(1.1f - s * .12f);
    };
    float v = test(b, (float)b) + test(-b, (float)b) + test(b * w, (float)b) + test(-b * w, (float)b);
    v += test(a * w + b, (float)a) + test(-a * w - b, (float)a) + test(a - b * w, (float)a) + test(b * w - a, (float)a);
    return .125f * v;
  }
};

struct Pixel {
  V p, n, ray;
  Ink ink;
  float d, nv, nd, l, ao;
  int i, x, y;
};

struct Frame {
  int w, h;
  vector<V> pix;
  Frame(int width, int height) : w(width), h(height), pix((size_t)w * (size_t)h) {}
  V &at(int x, int y) { return pix[(size_t)y * w + x]; }
  V sample(int x, int y) const { return pix[(size_t)std::clamp(y, 0, h - 1) * w + std::clamp(x, 0, w - 1)]; }
  V bilerp(float x, float y) const {
    int i = (int)floorf(x), j = (int)floorf(y);
    return mix(mix(sample(i, j), sample(i + 1, j), x - i), mix(sample(i, j + 1), sample(i + 1, j + 1), x - i), y - j);
  }
  void blur(int radius) {
    vector<V> tmp((size_t)w * (size_t)h);
    float inv = 1.f / (2 * radius + 1);
    for (int y = 0; y < h; y++) {
      V s = O;
      for (int i = -radius; i <= radius; i++) s += sample(i, y);
      for (int x = 0; x < w; x++) {
        tmp[(size_t)y * w + x] = s * inv;
        s += sample(x + radius + 1, y) - sample(x - radius, y);
      }
    }
    pix.swap(tmp);
    for (int x = 0; x < w; x++) {
      V s = O;
      for (int i = -radius; i <= radius; i++) s += sample(x, i);
      for (int y = 0; y < h; y++) {
        tmp[(size_t)y * w + x] = s * inv;
        s += sample(x, y + radius + 1) - sample(x, y - radius);
      }
    }
    pix.swap(tmp);
  }
  Frame down(int factor) const {
    Frame result(w / factor, h / factor);
    float inv = 1.f / (factor * factor);
    for (int y = 0; y < result.h; y++)
      for (int x = 0; x < result.w; x++) {
        V c = O;
        for (int j = 0; j < factor; j++)
          for (int i = 0; i < factor; i++) c += pix[(size_t)(y * factor + j) * w + x * factor + i];
        result.at(x, y) = c * inv;
      }
    return result;
  }
  void halo(float strength, float threshold = .75f, float width = .014f) {
    const int R = 4;
    Frame buf = down(R);
    int rad = max(1, int(width * buf.w));
    for (auto &p : buf.pix) p *= max(0.f, lum(p) - threshold);
    buf.blur(rad);
    buf.blur(rad);
#pragma omp parallel for schedule(static)
    for (int y = 0; y < h; y++)
      for (int x = 0; x < w; x++) at(x, y) += buf.bilerp((x + .5f) / R - .5f, (y + .5f) / R - .5f) * strength;
  }
  void output() const {
    vector<unsigned char> line((size_t)w * 3);
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        V c = saturate(pix[(size_t)y * w + x]) * 255.f + .5f;
        line[3 * x] = (unsigned char)c.x;
        line[3 * x + 1] = (unsigned char)c.y;
        line[3 * x + 2] = (unsigned char)c.z;
      }
      std::fwrite(line.data(), 1, line.size(), stdout);
    }
  }
};

template <class Shader>
Frame develop(const Scene &scene, Camera cam, Sun sun, int w, int h, int ss, const Shader &shader) {
  Raster r(w * ss, h * ss);
  r.draw(scene, cam, sun);
  Frame film(w, h);
  float inv = 1.f / (ss * ss);
#pragma omp parallel for schedule(dynamic, 8)
  for (int y = 0; y < h; y++) {
    for (int x = 0; x < w; x++) {
      V sum = O;
      int m = (y * ss) * r.w + x * ss;
      bool fast = (ss == 2 && r.ids[m] == r.ids[m + 1] && r.ids[m] == r.ids[m + r.w] && r.ids[m] == r.ids[m + r.w + 1]);
      int rate = fast ? 1 : ss;
      for (int j = 0; j < rate; j++) {
        for (int k = 0; k < rate; k++) {
          int tx = x * ss + k, ty = y * ss + j, i = ty * r.w + tx;
          V v = cam.b.z + (cam.b.x * (tx - .5f * (r.w - 1)) + cam.b.y * (.5f * (r.h - 1) - ty)) * (1.f / r.focal);
          V ray = unit(v);
          if (r.ids[i] < 0) {
            sum += shader.sky(ray);
            continue;
          }
          const auto &f = scene.tris[r.ids[i]];
          float d = 1.f / r.z[i];
          V p = cam.b.p + v * d;
          V n = f.smooth ? unit(r.normal[i]) : r.normal[i];
          if (dot(n, ray) > 0) n = -n;
          float nd = dot(n, sun.dir);
          float l = nd > 0 ? r.shadow(p + n * (.95f / max(.001f, r.smul)), .5f / max(.001f, r.smul)) : 0.f;
          float ao = r.contact(i, d, shader.aoSize);
          Pixel a = {p, n, ray, f.ink, d, -dot(ray, n), nd, l, ao, i, tx, ty};
          sum += shader.surface(a, r);
        }
      }
      film.at(x, y) = sum * (fast ? 1.f : inv);
    }
  }
  return film;
}
