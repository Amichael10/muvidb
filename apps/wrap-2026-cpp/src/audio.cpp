// Procedural C++20 Stereo 48kHz WAV Synthesizer for MuviDB 2026 3D Recap
// Synced to the 18.0s (24 fps, 432 frames) edit clock:
//   0.0s: Proscenium Awakens | 3.3s: Poster Arcade + 3.04B | 7.4s: Genre Skyline | 11.2s: Top 5 Actors | 15.2s: Sunburst Closing
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

constexpr double TAU = 6.28318530717958647692;

inline double satd(double x) { return std::min(1.0, std::max(-1.0, x)); }
inline double envAD(double t, double a, double d) {
  if (t < 0.0 || t > a + d) return 0.0;
  if (t < a) return t / std::max(1e-5, a);
  return std::exp(-4.5 * (t - a) / std::max(1e-5, d));
}
inline double hashN(uint32_t x) {
  x ^= x >> 16;
  x *= 0x7feb352du;
  x ^= x >> 15;
  x *= 0x846ca68bu;
  x ^= x >> 16;
  return ((x & 0xffffffu) / 8388608.0) - 1.0;
}

void writeWav(const std::string &path, int sr, const std::vector<float> &L, const std::vector<float> &R) {
  uint32_t n = (uint32_t)L.size();
  uint32_t dataBytes = n * 4;
  uint32_t riffSize = 36 + dataBytes;
  FILE *f = std::fopen(path.c_str(), "wb");
  if (!f) return;
  auto w32 = [&](uint32_t v) { std::fwrite(&v, 4, 1, f); };
  auto w16 = [&](uint16_t v) { std::fwrite(&v, 2, 1, f); };
  std::fwrite("RIFF", 1, 4, f);
  w32(riffSize);
  std::fwrite("WAVEfmt ", 1, 8, f);
  w32(16);
  w16(1);
  w16(2);
  w32((uint32_t)sr);
  w32((uint32_t)sr * 4);
  w16(4);
  w16(16);
  std::fwrite("data", 1, 4, f);
  w32(dataBytes);
  for (uint32_t i = 0; i < n; i++) {
    int16_t sl = (int16_t)std::lround(satd(std::tanh(L[i] * 0.92)) * 32000.0);
    int16_t srSample = (int16_t)std::lround(satd(std::tanh(R[i] * 0.92)) * 32000.0);
    std::fwrite(&sl, 2, 1, f);
    std::fwrite(&srSample, 2, 1, f);
  }
  std::fclose(f);
}

int main(int argc, char **argv) {
  std::string outPath = argc > 1 ? argv[1] : "apps/wrap-2026-cpp/out/soundtrack.wav";
  const int sr = 48000;
  const double dur = 18.0;
  const int N = int(sr * dur);
  std::vector<float> L(N, 0.f), R(N, 0.f);

  auto addStereo = [&](int i, double l, double r) {
    if (i >= 0 && i < N) {
      L[i] += (float)l;
      R[i] += (float)r;
    }
  };

  auto addHit = [&](double t0, double len, auto fn) {
    int s0 = std::max(0, int(t0 * sr));
    int s1 = std::min(N, int((t0 + len) * sr));
    for (int i = s0; i < s1; i++) {
      double lt = (i - s0) / double(sr);
      auto [l, r] = fn(lt);
      addStereo(i, l, r);
    }
  };

  // Warm bass/brass pad chord progression across the 5 beats (D minor9 -> Bbmaj7 -> Gm9 -> A7sus4 -> Dm9)
  const double chordStarts[5] = {0.0, 3.3, 7.4, 11.2, 15.2};
  const double chordEnds[5] = {3.45, 7.55, 11.35, 15.35, 17.92};
  const double chordNotes[5][4] = {
      {73.42, 146.83, 220.00, 261.63}, // Dm7
      {58.27, 174.61, 220.00, 293.66}, // Bbmaj7
      {98.00, 196.00, 233.08, 349.23}, // Gm7
      {110.00, 164.81, 220.00, 329.63}, // Asus/A7
      {73.42, 146.83, 261.63, 329.63}, // Dm9 resolve
  };
  for (int c = 0; c < 5; c++) {
    double durC = chordEnds[c] - chordStarts[c];
    addHit(chordStarts[c], durC, [&](double lt) {
      double fadeIn = std::min(1.0, lt / 0.35);
      double fadeOut = std::min(1.0, (durC - lt) / (c == 4 ? 0.85 : 0.25));
      double env = fadeIn * fadeOut * (c == 0 ? 0.28 : 0.25);
      double l = 0.0, r = 0.0;
      for (int k = 0; k < 4; k++) {
        double f = chordNotes[c][k];
        double pan = (k % 2 == 0) ? -0.25 : 0.25;
        double sig = std::sin(TAU * f * lt) * 0.65 + std::sin(TAU * f * 2.0 * lt) * 0.22 + std::sin(TAU * f * 3.0 * lt) * 0.08;
        l += sig * (0.5 - pan * 0.35);
        r += sig * (0.5 + pan * 0.35);
      }
      return std::pair<double, double>{l * env * 0.35, r * env * 0.35};
    });
  }

  // Transition brass whooshes & mechanical latch chimes at beat boundaries
  const double cues[5] = {0.05, 3.30, 7.40, 11.20, 15.20};
  const double cueFreqs[5] = {293.66, 349.23, 392.00, 440.00, 587.33};
  for (int c = 0; c < 5; c++) {
    addHit(cues[c], 0.95, [&](double lt) {
      double whoosh = std::exp(-lt * 4.5) * hashN((uint32_t)(lt * 48000 + c * 999)) * 0.14;
      double chime = envAD(lt, 0.008, 0.85) * (std::sin(TAU * cueFreqs[c] * lt) * 0.22 + std::sin(TAU * cueFreqs[c] * 2.0 * lt) * 0.08);
      double sub = envAD(lt, 0.01, 0.45) * std::sin(TAU * (85.0 * std::exp(-lt * 5.0) + 42.0) * lt) * 0.38;
      return std::pair<double, double>{whoosh * 0.7 + chime + sub, whoosh * 0.9 + chime + sub};
    });
  }

  // Synced ticks for the 6 rising genre bars in Shot 3 (7.48s .. 8.18s)
  for (int i = 0; i < 6; i++) {
    double tBar = 7.48 + i * 0.14;
    double f = 440.0 * std::pow(2.0, i * 2.0 / 12.0);
    addHit(tBar, 0.28, [&](double lt) {
      double e = envAD(lt, 0.003, 0.24);
      double s = std::sin(TAU * f * lt) * e * 0.16;
      double pan = (i - 2.5) * 0.12;
      return std::pair<double, double>{s * (1.0 - pan), s * (1.0 + pan)};
    });
  }

  // Afrobeat-inspired groove (116 BPM -> step = 0.12931s sixteenth, 8th = 0.25862s) from 3.3s to 15.2s
  const double beat = 60.0 / 116.0;
  const double step16 = beat / 4.0;
  for (int s = 0; s < int((15.1 - 3.3) / step16); s++) {
    double ts = 3.3 + s * step16;
    int m = s % 16;
    // Syncopated Afrobeat kick (steps 0, 6, 10, 12)
    if (m == 0 || m == 6 || m == 10) {
      addHit(ts, 0.22, [&](double lt) {
        double freq = 115.0 * std::exp(-lt * 22.0) + 48.0;
        double e = envAD(lt, 0.003, 0.18);
        double sig = std::sin(TAU * freq * lt) * e * 0.34;
        return std::pair<double, double>{sig, sig};
      });
    }
    // Warm rim/woodblock clave (steps 3, 6, 12, 14)
    if (m == 3 || m == 6 || m == 12 || m == 14) {
      double fRim = (m == 6 || m == 14) ? 620.0 : 510.0;
      addHit(ts, 0.11, [&](double lt) {
        double e = envAD(lt, 0.002, 0.08);
        double sig = (std::sin(TAU * fRim * lt) + 0.35 * std::sin(TAU * fRim * 2.1 * lt)) * e * 0.13;
        return std::pair<double, double>{sig * 0.85, sig * 1.1};
      });
    }
    // Crisp soft shaker on off-beats
    if (m % 2 == 1) {
      addHit(ts, 0.055, [&](double lt) {
        double e = envAD(lt, 0.002, 0.045);
        double n = hashN((uint32_t)(s * 4096 + int(lt * sr)));
        double sig = n * e * 0.045;
        return std::pair<double, double>{sig * 1.1, sig * 0.8};
      });
    }
    // Melodic warm log-drum pulse (D3 / F3 / A3 / C4)
    if (m == 0 || m == 3 || m == 8 || m == 11) {
      const double notes[4] = {146.83, 174.61, 220.0, 261.63};
      double fLog = notes[(s / 4 + m) % 4];
      addHit(ts, 0.24, [&](double lt) {
        double e = envAD(lt, 0.004, 0.20);
        double sig = std::sin(TAU * fLog * lt + 0.6 * std::sin(TAU * fLog * 0.5 * lt) * std::exp(-lt * 15.0)) * e * 0.18;
        return std::pair<double, double>{sig, sig};
      });
    }
  }

  // Clean fade out at very end (17.7s -> 18.0s)
  for (int i = int(17.7 * sr); i < N; i++) {
    float g = float(N - 1 - i) / float(N - int(17.7 * sr));
    L[i] *= g;
    R[i] *= g;
  }

  writeWav(outPath, sr, L, R);
  std::fprintf(stderr, "Wrote %s (%.1fs, %dHz stereo)\n", outPath.c_str(), dur, sr);
  return 0;
}
