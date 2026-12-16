// MuviDB 2026 End-of-Year Recap — C++20 3D Art Deco Film Renderer
// Adapted from code-to-video-cpp Style #176 (Art Deco / Mirror / Halo)
#include "studio.h"
#include <filesystem>
#include <iostream>

#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

namespace fs = std::filesystem;

enum Mat {
  matObsidian = 0,
  matBrass = 1,
  matGold = 2,
  matOrange = 3,
  matCream = 4,
  matPlaque = 5,
  matFloor = 6
};

struct MirrorState {
  Frame duplicate{1, 1};
  bool inMirror = false;
  V image(const Pixel &a, const Raster &r, float dx = 0, float dy = 0) const {
    return duplicate.bilerp((a.x + .5f) * duplicate.w / float(r.w) + dx - .5f,
                            (a.y + .5f) * duplicate.h / float(r.h) + dy - .5f);
  }
};

struct WrapStage {
  Scene scene;
  Camera cam;
  Sun sun;
  MirrorState mirror;
  vector<Texture> textures;
  float aoSize = 0.06f;
  float t = 0.f;

  Ink inkObsidian{0x140C09, matObsidian};
  Ink inkBrass{0x9E5D28, matBrass};
  Ink inkGold{0xE3A74C, matGold};
  Ink inkOrange{0xFF5C00, matOrange};
  Ink inkCream{0xFFF1E4, matCream};
  Ink inkFloor{0x100A08, matFloor};

  V sky(V ray) const {
    float h = sat(ray.y * 1.35f + 0.08f);
    V zenith = rgb(0x090608);
    V mid = rgb(0x1C0E0A);
    V horizon = rgb(0x3A170A);
    V c = mix(horizon, mid, ease(0.f, 0.35f, h));
    c = mix(c, zenith, ease(0.28f, 0.95f, h));
    // Warm theatrical backlight behind center stage (-Z)
    float spot = powf(sat(dot(unit(V(ray.x, ray.y - 0.12f, ray.z)), unit(V(0, 0.15f, -1.f)))), 6.f);
    c += rgb(0xFF5C00) * (spot * 0.22f);
    return c;
  }

  V surface(const Pixel &a, const Raster &r) const {
    if (a.ink.mat == matFloor) {
      float rad = sqrtf(a.p.x * a.p.x + a.p.z * a.p.z);
      float ring1 = sat(1.f - fabsf(fract(rad * 0.48f) - 0.5f) * 32.f) * 0.22f;
      float ring2 = sat(1.f - fabsf(rad - 2.6f) * 14.f) * 0.35f;
      V baseCol = rgb(0x0F0907) + rgb(0xD69845) * ring1 + rgb(0xFF5C00) * ring2;
      float fres = 0.34f + 0.42f * powf(sat(1.f - a.nv), 2.2f);
      float ripple = noise(a.p.x * 2.4f, a.p.z * 2.4f) * 0.45f;
      V refl = mirror.inMirror ? rgb(0x0D0706) : mirror.image(a, r, ripple, ripple * 0.5f);
      float spotPool = expf(-(a.p.x * a.p.x * 0.045f + a.p.z * a.p.z * 0.022f));
      float lightFactor = mix(0.40f, 1.0f, a.l);
      V litBase = baseCol * (0.45f + 0.78f * spotPool * lightFactor);
      return mix(litBase, refl * 0.58f, fres);
    }

    if (a.ink.mat == matPlaque && a.ink.plaqueId >= 0 && a.ink.plaqueId < (int)scene.plaques.size()) {
      const auto &pm = scene.plaques[a.ink.plaqueId];
      V rel = a.p - pm.origin;
      float u = dot(rel, pm.uAxis);
      float v = dot(rel, pm.vAxis);
      V tex = textures[pm.texId].sample(u, v);
      // Crisp, vibrant museum lightbox illumination + subtle glass sheen
      V hvec = unit(sun.dir - a.ray);
      float spec = powf(sat(dot(a.n, hvec)), 42.f) * 0.16f;
      float key = 0.78f + 0.26f * sat(a.nd) * mix(0.45f, 1.0f, a.l);
      float ao = 1.f - 0.18f * a.ao;
      return tex * (key * ao) + rgb(0xFFE4C4) * spec;
    }

    V base = a.ink.color;
    V hvec = unit(sun.dir - a.ray);
    float diff = sat(a.nd) * mix(0.22f, 1.0f, a.l);
    float backRim = powf(sat(1.f - a.nv), 3.0f);
    float ao = 1.f - 0.42f * a.ao;

    if (a.ink.mat == matOrange) {
      // Self-luminous MuviDB signal orange with warm highlight
      float spec = powf(sat(dot(a.n, hvec)), 24.f) * 0.45f;
      return base * (0.85f + 0.42f * diff) * ao + rgb(0xFFD2A6) * (spec + backRim * 0.28f);
    }

    if (a.ink.mat == matGold || a.ink.mat == matBrass) {
      // Paired vertical Art Deco highlight stripes (Style #176 signature)
      V reflDir = reflect(a.ray, a.n);
      float stripe = powf(sat(sinf(reflDir.x * 7.5f + reflDir.z * 2.5f) * 0.5f + 0.5f), 6.f);
      float spec = powf(sat(dot(a.n, hvec)), 28.f);
      V specTint = a.ink.mat == matGold ? rgb(0xFFE3A8) : rgb(0xE8A85A);
      V col = base * (0.28f + 0.85f * diff) * ao;
      col += specTint * (spec * 0.55f + stripe * 0.34f + backRim * 0.24f);
      return col;
    }

    if (a.ink.mat == matCream) {
      float spec = powf(sat(dot(a.n, hvec)), 16.f) * 0.18f;
      return base * (0.45f + 0.65f * diff) * ao + rgb(0xFFFFFF) * spec;
    }

    // Obsidian stone / architectural backing
    float spec = powf(sat(dot(a.n, hvec)), 32.f) * 0.22f;
    return base * (0.26f + 0.72f * diff) * ao + rgb(0xD98B4E) * (spec + backRim * 0.14f);
  }

  void addPedestal(V center, float w, float d, float h, bool orangeRing = false) {
    if (h <= 0.02f) return;
    // Stepped 2-tier Art Deco plinth with fluted front brass ribs seated at y = 0
    float baseH = min(0.18f, h * 0.35f);
    scene.box({center.x, baseH * 0.5f, center.z}, {w + 0.22f, baseH, d + 0.22f}, inkObsidian);
    scene.box({center.x, baseH + 0.025f, center.z}, {w + 0.14f, 0.05f, d + 0.14f}, orangeRing ? inkOrange : inkGold);
    float bodyH = max(0.01f, h - baseH - 0.05f);
    float bodyMidY = baseH + 0.05f + bodyH * 0.5f;
    scene.box({center.x, bodyMidY, center.z}, {w, bodyH, d}, inkObsidian);
    if (bodyH > 0.35f) {
      for (int r = -2; r <= 2; r++) {
        float rx = center.x + float(r) * (w * 0.17f);
        scene.box({rx, bodyMidY, center.z + d * 0.5f + 0.01f}, {0.045f, bodyH - 0.12f, 0.03f}, (r == 0 && orangeRing) ? inkOrange : inkBrass);
      }
    }
    scene.box({center.x, h - 0.03f, center.z}, {w + 0.08f, 0.06f, d + 0.08f}, inkBrass);
  }

  void buildStageBase() {
    // Distant dark Art Deco proscenium ribs at z = -12 for depth (floor added after mirror pass!)
    for (int i = -6; i <= 6; i++) {
      if (i == 0) continue;
      float x = float(i) * 1.45f;
      float h = 7.5f - fabsf(float(i)) * 0.65f;
      scene.box({x, h * 0.5f, -10.5f}, {0.32f, h, 0.45f}, inkObsidian);
      scene.box({x, h * 0.5f, -10.25f}, {0.06f, h - 0.3f, 0.06f}, (abs(i) % 2 == 0) ? inkBrass : inkObsidian);
    }
  }

  void addMirrorFloor() {
    // Large mirror-lacquer floor plane at y = 0 (added AFTER Mirror::silver pass so reflection rays aren't occluded!)
    scene.quad({-26.f, 0.f, -26.f}, {26.f, 0.f, -26.f}, {26.f, 0.f, 26.f}, {-26.f, 0.f, 26.f}, inkFloor);
  }

  // Shot 1 (0.0s - 3.3s): Proscenium Awakens + Hero 2026 Wrapped Monolith
  void buildShot1(float lt) {
    float rise = easeOutCubic(0.05f, 1.35f, lt);
    float monoY = mix(-1.4f, 2.15f, rise);
    // Clipped plinth & hero monolith
    if (monoY > 0.f) {
      addPedestal({0, 0, 0}, 2.8f, 0.65f, max(0.05f, monoY - 1.38f), true);
      Basis hb = {V(0, max(1.42f * rise, monoY), 0)};
      scene.addPlaque(hb, 2.75f, 2.75f, 0.24f, 0, matPlaque, inkObsidian, inkGold, true, inkOrange);
    }
    // 10 flanking Art Deco brass & orange organ fins (#176 signature)
    for (int i = 1; i <= 6; i++) {
      float delay = 0.15f + (i - 1) * 0.14f;
      float grow = easeOutCubic(delay, delay + 1.0f, lt);
      float h = (3.7f - i * 0.38f) * grow;
      if (h <= 0.05f) continue;
      for (int s : {-1, 1}) {
        float x = s * (1.72f + (i - 1) * 0.38f);
        float z = -0.22f - (i - 1) * 0.14f;
        scene.box({x, h * 0.5f, z}, {0.22f, h, 0.28f}, (i % 2 == 1) ? inkGold : inkBrass);
        scene.box({x, h + 0.06f, z}, {0.16f, 0.12f, 0.22f}, (i <= 2) ? inkOrange : inkGold);
      }
    }
    V camPos = mix(V(0.55f, 0.95f, 7.8f), V(0.0f, 1.98f, 6.45f), ease(0.0f, 2.6f, lt));
    V aim = mix(V(0.0f, 1.45f, 0.0f), V(0.0f, 1.85f, 0.0f), ease(0.0f, 2.0f, lt));
    cam.look(camPos, aim, mix(46.f, 43.f, ease(0.0f, 2.8f, lt)));
  }

  // Shot 2 (3.3s - 7.4s): Poster Arcade + 3.04B Tracked Views
  void buildShot2(float lt) {
    // 8 poster monoliths flanking a grand aisle (4 pairs at z = 9.2, 6.8, 4.4, 0.85)
    // Put #1 & #2 top posters (tex 3, 4) at the hero focal rotunda (pair 3, z = 0.85)
    const float zs[4] = {9.2f, 6.8f, 4.4f, 0.85f};
    const int texMap[4][2] = {{9, 10}, {7, 8}, {5, 6}, {3, 4}};
    for (int pair = 0; pair < 4; pair++) {
      float appear = easeOutCubic(0.05f + pair * 0.28f, 0.85f + pair * 0.28f, lt);
      float z = zs[pair];
      for (int side = 0; side < 2; side++) {
        int texIdx = texMap[pair][side];
        float s = (side == 0) ? -1.f : 1.f;
        float x = s * (pair == 3 ? 1.62f : 1.98f);
        float pedH = 0.58f * appear;
        float slabH = 1.78f * appear;
        if (slabH < 0.08f) continue;
        addPedestal({x, 0, z}, 1.12f, 0.44f, pedH, pair == 3);
        Basis pb = Basis{V(x, pedH + slabH * 0.5f + 0.04f, z)}.yaw(-s * (pair == 3 ? 0.22f : 0.36f));
        scene.addPlaque(pb, 1.18f, slabH, 0.16f, texIdx, matPlaque, inkObsidian, inkGold, pair == 3, inkOrange);
      }
    }
    // Center 3.04B Views monument at z = -0.55
    float centerRise = easeOutCubic(1.25f, 2.35f, lt);
    if (centerRise > 0.04f) {
      addPedestal({0, 0, -0.55f}, 2.95f, 0.72f, 0.95f * centerRise, true);
      Basis vb = {V(0, 0.95f * centerRise + 1.12f * centerRise, -0.55f)};
      scene.addPlaque(vb, 2.75f, 2.06f * centerRise, 0.22f, 1, matPlaque, inkObsidian, inkOrange, true, inkOrange);
      // Flanking tall brass pylons behind the monument
      for (int s : {-1, 1}) {
        scene.box({s * 1.85f, 2.1f * centerRise, -1.05f}, {0.28f, 4.2f * centerRise, 0.32f}, inkGold);
        scene.box({s * 1.85f, 4.2f * centerRise + 0.08f, -1.05f}, {0.22f, 0.16f, 0.26f}, inkOrange);
      }
    }
    // Smooth fly-through along -Z into the 3.04B focal rotunda
    float fly = ease(0.0f, 3.15f, lt);
    V camPos = mix(V(0.0f, 1.54f, 12.9f), V(0.0f, 2.02f, 6.95f), fly);
    V aim = mix(V(0.0f, 1.48f, 4.0f), V(0.0f, 1.86f, -0.45f), ease(0.3f, 2.9f, lt));
    cam.look(camPos, aim, mix(48.f, 48.f, fly));
  }

  // Shot 3 (7.4s - 11.2s): Genre Skyline Bars + 29,804 Actor Credits
  void buildShot3(float lt) {
    // 6 genre columns (counts: 1912, 366, 253, 235, 201, 107) in 2 crisp tiers
    // Back tier: #2 Romance (left), #1 Drama (center tallest), #3 Comedy (right)
    // Front tier: #4 Thriller (left), #5 Family (center), #6 Action (right)
    struct Bar {
      int tex;
      float x, z, barH, plaqueY;
      bool orange;
    };
    const Bar bars[6] = {
        {11, 0.0f, -1.1f, 3.35f, 2.75f, true},   // #1 Drama 1912
        {12, -1.62f, -1.1f, 2.65f, 2.45f, false}, // #2 Romance 366
        {13, 1.62f, -1.1f, 2.45f, 2.32f, false},  // #3 Comedy 253
        {14, -1.55f, 1.15f, 1.45f, 0.88f, false}, // #4 Thriller 235
        {15, 0.0f, 1.15f, 1.38f, 0.82f, false},   // #5 Family 201
        {16, 1.55f, 1.15f, 1.25f, 0.75f, false},  // #6 Action 107
    };
    for (int i = 0; i < 6; i++) {
      float delay = 0.08f + i * 0.14f;
      float grow = easeOutCubic(delay, delay + 0.95f, lt);
      float bh = bars[i].barH * grow;
      if (bh < 0.06f) continue;
      scene.box({bars[i].x, bh * 0.5f, bars[i].z}, {0.95f, bh, 0.72f}, bars[i].orange ? inkBrass : inkObsidian);
      scene.box({bars[i].x, bh + 0.05f, bars[i].z}, {1.02f, 0.10f, 0.78f}, bars[i].orange ? inkOrange : inkGold);
      Basis pb = {V(bars[i].x, bars[i].plaqueY * grow, bars[i].z + 0.42f)};
      scene.addPlaque(pb, 1.08f, 1.35f * grow, 0.12f, bars[i].tex, matPlaque, inkObsidian, bars[i].orange ? inkOrange : inkGold, bars[i].orange, inkOrange);
    }
    // Floating 29,804 Actor Credits Marquee at top center
    float topGrow = easeOutCubic(0.85f, 1.85f, lt);
    if (topGrow > 0.05f) {
      Basis cb = {V(0.0f, mix(5.8f, 4.55f, topGrow), -1.35f)};
      scene.addPlaque(cb, 2.85f, 2.14f, 0.22f, 2, matPlaque, inkObsidian, inkGold, true, inkOrange);
      // Support brass pylons rising from floor to marquee
      for (int s : {-1, 1}) {
        scene.box({s * 2.35f, 2.4f * topGrow, -1.45f}, {0.22f, 4.8f * topGrow, 0.24f}, inkGold);
      }
    }
    float orbit = ease(0.0f, 2.75f, lt);
    V camPos = mix(V(1.75f, 1.45f, 8.2f), V(0.0f, 2.32f, 8.65f), orbit);
    V aim = mix(V(0.0f, 1.75f, 0.0f), V(0.0f, 2.48f, -0.25f), orbit);
    cam.look(camPos, aim, 46.f);
  }

  // Shot 4 (11.2s - 15.2s): Top 5 Most Cast Actors Podium
  void buildShot4(float lt) {
    struct PodiumSlot {
      int tex;
      float x, y, z, w, h, pedH, yaw;
      bool hero;
    };
    const PodiumSlot slots[5] = {
        {17, 0.0f, 3.18f, -0.15f, 1.56f, 2.13f, 2.02f, 0.0f, true},      // #1 Odunlade Adekola (169)
        {18, -1.84f, 2.52f, -0.55f, 1.18f, 1.61f, 1.64f, 0.18f, false}, // #2 Ayo Olaiya (130)
        {19, 1.84f, 2.52f, -0.55f, 1.18f, 1.61f, 1.64f, -0.18f, false}, // #3 Anike Ami (129)
        {20, -1.24f, 0.92f, 1.05f, 1.06f, 1.45f, 0.16f, 0.15f, false},  // #4 Habeeb Alagbe (123)
        {21, 1.24f, 0.92f, 1.05f, 1.06f, 1.45f, 0.16f, -0.15f, false},  // #5 Saliu Gbolagade (120)
    };
    for (int i = 0; i < 5; i++) {
      float delay = (i == 0) ? 0.35f : (i <= 2 ? 0.15f : 0.0f);
      float grow = easeOutCubic(delay, delay + 1.05f, lt);
      if (grow < 0.05f) continue;
      const auto &sl = slots[i];
      addPedestal({sl.x, 0, sl.z}, sl.w * 0.92f, 0.55f, sl.pedH * grow, sl.hero);
      Basis ab = Basis{V(sl.x, sl.y * grow, sl.z)}.yaw(sl.yaw);
      scene.addPlaque(ab, sl.w, sl.h * grow, 0.18f, sl.tex, matPlaque, inkObsidian, sl.hero ? inkOrange : inkGold, sl.hero, inkOrange);
    }
    // Glowing brass halo crown tucked cleanly behind #1 Odunlade Adekola
    float ringGrow = easeOutCubic(0.6f, 1.8f, lt);
    if (ringGrow > 0.05f) {
      scene.torus({0, 3.22f, -0.52f}, X, Y, 1.04f * ringGrow, 0.042f, inkOrange, 48, 8);
      scene.torus({0, 3.22f, -0.58f}, X, Y, 1.18f * ringGrow, 0.028f, inkGold, 48, 8);
    }
    float track = ease(0.0f, 2.75f, lt);
    V camPos = mix(V(-1.65f, 1.65f, 7.1f), V(0.0f, 2.02f, 8.05f), track);
    V aim = mix(V(-0.35f, 1.95f, 0.1f), V(0.0f, 2.05f, 0.0f), track);
    cam.look(camPos, aim, mix(44.f, 47.f, track));
  }

  // Shot 5 (15.2s - 18.0s): Sunburst Crown & Closing
  void buildShot5(float lt) {
    float fan = easeOutCubic(0.10f, 1.75f, lt);
    float rise = easeOutCubic(0.0f, 0.95f, lt);
    addPedestal({0, 0, 0.25f}, 2.95f, 0.72f, 0.72f * rise, true);
    Basis cb = {V(0.0f, 0.72f * rise + 1.48f, 0.25f)};
    scene.addPlaque(cb, 2.85f, 2.85f, 0.24f, 22, matPlaque, inkObsidian, inkOrange, true, inkOrange);

    // 24 radial Art Deco sunburst pipes opening behind the closing plaque (#176 signature)
    for (int i = -11; i <= 11; i++) {
      float ang = float(i) * 0.072f * fan;
      float lenPipe = (4.15f - fabsf(float(i)) * 0.11f) * (0.35f + 0.65f * fan);
      V pivot = {0.f, 2.08f, -0.45f};
      V dir = {sinf(ang), cosf(ang), 0.f};
      V endPt = pivot + dir * lenPipe;
      if (endPt.y < 0.05f) continue;
      scene.tube(pivot + dir * 1.15f, endPt, 0.062f, 0.042f, (abs(i) % 2 == 0) ? inkGold : inkOrange, 10);
    }
    float pull = ease(0.0f, 2.15f, lt);
    V camPos = mix(V(0.0f, 1.95f, 5.85f), V(0.0f, 2.08f, 7.65f), pull);
    cam.look(camPos, V(0.0f, 2.05f, 0.2f), mix(44.f, 48.f, pull));
  }

  void build(float timeSec, int w, int h) {
    t = timeSec;
    scene.tris.clear();
    scene.plaques.clear();
    sun.dir = unit(V(0.42f, 0.74f, 0.52f));
    sun.target = O;
    sun.extent = 24.f;
    sun.resolution = 1400;

    buildStageBase();
    if (t < 3.3f) {
      buildShot1(t);
    } else if (t < 7.4f) {
      buildShot2(t - 3.3f);
    } else if (t < 11.2f) {
      buildShot3(t - 7.4f);
    } else if (t < 15.2f) {
      buildShot4(t - 11.2f);
    } else {
      buildShot5(t - 15.2f);
    }

    // Mirror floor reflection pass (Style #176 Mirror::silver) — floor added AFTER so it doesn't occlude reflections!
    Camera v = cam;
    v.b.p.y = -v.b.p.y;
    v.b.x.y *= -1.f;
    v.b.y.y *= -1.f;
    v.b.z.y *= -1.f;
    Sun reflSun = sun;
    reflSun.resolution = 0;
    mirror.inMirror = true;
    mirror.duplicate = develop(scene, v, reflSun, w / 2, h / 2, 1, *this);
    mirror.duplicate.blur(1);
    mirror.inMirror = false;

    addMirrorFloor();
  }
};

int main(int argc, char **argv) {
#ifdef _WIN32
  _setmode(_fileno(stdout), _O_BINARY);
#endif
  int w = argc > 1 ? std::atoi(argv[1]) : 1080;
  int h = argc > 2 ? std::atoi(argv[2]) : 1920;
  int startFrame = argc > 3 ? std::atoi(argv[3]) : 0;
  int frameCount = argc > 4 ? std::atoi(argv[4]) : 432;
  std::string assetsDir = argc > 5 ? argv[5] : "apps/wrap-2026-cpp/assets";
  int ss = argc > 6 ? std::atoi(argv[6]) : 2;
  const float fps = 24.f;

  vector<std::string> texFiles = {
      "tex_00_hero.ppm",
      "tex_01_views.ppm",
      "tex_02_credits.ppm",
      "tex_poster_0.ppm",
      "tex_poster_1.ppm",
      "tex_poster_2.ppm",
      "tex_poster_3.ppm",
      "tex_poster_4.ppm",
      "tex_poster_5.ppm",
      "tex_poster_6.ppm",
      "tex_poster_7.ppm",
      "tex_genre_0.ppm",
      "tex_genre_1.ppm",
      "tex_genre_2.ppm",
      "tex_genre_3.ppm",
      "tex_genre_4.ppm",
      "tex_genre_5.ppm",
      "tex_actor_0.ppm",
      "tex_actor_1.ppm",
      "tex_actor_2.ppm",
      "tex_actor_3.ppm",
      "tex_actor_4.ppm",
      "tex_22_closing.ppm",
  };

  WrapStage stage;
  stage.textures.resize(texFiles.size());
  for (size_t i = 0; i < texFiles.size(); i++) {
    fs::path p = fs::path(assetsDir) / texFiles[i];
    if (!stage.textures[i].loadPPM(p.string())) {
      std::fprintf(stderr, "Failed to load texture: %s\n", p.string().c_str());
      return 1;
    }
  }

  for (int f = startFrame; f < startFrame + frameCount; f++) {
    float t = float(f) / fps;
    stage.build(t, w, h);
    Frame img = develop(stage.scene, stage.cam, stage.sun, w, h, ss, stage);
    img.halo(0.28f, 0.76f, 0.014f);
    img.output();
    if (f % 24 == 0 || f == startFrame + frameCount - 1) {
      std::fprintf(stderr, "Rendered frame %d/%d (t=%.2fs)\n", f, startFrame + frameCount - 1, t);
    }
  }
  return 0;
}
