// Frost guard learning and weather decisions (thermostat.h).
// g++ -std=c++17 -o frost_guard_test tools/frost_guard_test.cpp && ./frost_guard_test
#include "../firmware/heater_web_esp32/thermostat.h"
#include <stdio.h>

static int fails = 0;
static void expect(bool ok, const char *what) {
    if (ok) return;
    fprintf(stderr, "FAIL %s\n", what);
    fails++;
}

static AutoCfg frost() { AutoCfg c; c.mode = AM_FROST; return c; }   // on 1.7 C, off 10 C, coldRest 90 min

// A frost run that has been going 40 min and just reached frostOff.
static AutoOut atFrostOff(AutoState &s, float outC) {
    AutoCfg c = frost();
    AutoIn in;
    in.now = 50 * 60000UL; in.heaterLive = true; in.st = 'R'; in.lit = true; in.level = 2;
    in.roomC = 10.2f; in.runStartMs = 10 * 60000UL; in.outC = outC;
    AutoOut o;
    autoStep(c, in, s, o, false);
    return o;
}

int main() {
    // no weather, nothing learned: stops at frostOff, as before
    { AutoState s; AutoOut o = atFrostOff(s, NAN); expect(o.cmd == AC_OFF, "no data: stop at frostOff"); }

    // learned shed + bitter night: rest = ln((10+15)/(1.7+15))/0.004 ~ 100 min... make it leaky: k 0.01 -> ~40 min
    { AutoState s; s.lossK = 0.01f; AutoOut o = atFrostOff(s, -15.f);
      expect(o.cmd != AC_OFF && o.target == 1, "cold night predicted: idle at level 1");
      expect(s.coldNight && s.rest > 30.f && s.rest < 50.f, "rest ~40 min"); }

    // same shed, mild night: rest > 90 min -> stop
    { AutoState s; s.lossK = 0.01f; AutoOut o = atFrostOff(s, 0.f); expect(o.cmd == AC_OFF, "mild night: stop"); }

    // outside above frostOn: never a cold night, even with nothing learned
    { AutoState s; s.coldNight = true; AutoOut o = atFrostOff(s, 5.f);
      expect(o.cmd == AC_OFF && !s.coldNight, "outside above frostOn: stop"); }

    // weather stale (NAN) and no drop rate: reactive cold-night rule still works
    { AutoState s; s.lossK = 0.01f; s.coldNight = true; AutoOut o = atFrostOff(s, NAN);
      expect(o.cmd != AC_OFF && o.target == 1, "no weather: reactive cold night idles"); }

    // learn the drop rate and heat-loss factor over an off period
    {
        AutoCfg c = frost(); AutoState s; AutoOut o; AutoIn in;
        in.heaterLive = true; in.st = 'O'; in.outC = -10.f; in.offSinceMs = 1;
        for (uint32_t m = 0; m <= 40; m++) {                        // 9 C -> 7 C in 40 min
            in.now = 1 + m * 60000UL; in.roomC = 9.f - m * 0.05f;
            autoStep(c, in, s, o, false);
        }
        expect(fabsf(s.liveDrop - 0.05f) < 0.002f, "live drop 0.05 C/min");
        in.st = 'R'; in.now += 60000UL; autoStep(c, in, s, o, false);
        expect(fabsf(s.drop - 0.05f) < 0.002f, "drop kept when it restarts");
        expect(fabsf(s.lossK - 0.05f / 18.f) < 0.0003f, "k = drop / (room avg - outside)");
        autoReset(s);
        expect(!isnan(s.lossK), "mode change keeps k");
    }

    // learn the warm-up lag from a frost start, then start early by it
    {
        AutoCfg c = frost(); AutoState s; AutoOut o; AutoIn in;
        in.heaterLive = true; in.st = 'O'; in.roomC = 1.5f; in.now = 1000;
        autoStep(c, in, s, o, false);
        expect(o.cmd == AC_ON, "starts at frostOn");
        in.st = 'R'; in.lit = true; in.level = 2; in.runStartMs = 1000;
        for (uint32_t m = 1; m <= 12; m++) {                        // dips to 1.2 C, then +0.3 C at 12 min
            in.now = 1000 + m * 60000UL; in.roomC = m < 8 ? 1.5f - m * 0.04f : 1.2f + (m - 8) * 0.075f;
            autoStep(c, in, s, o, false);
        }
        expect(fabsf(s.warmLag - 12.f) < 0.1f, "warm lag 12 min");

        AutoState t; t.warmLag = 10.f; t.lossK = 0.01f;             // drop at 2.5 C, out -5: 0.075 C/min -> lead 0.75 C
        in = AutoIn(); in.heaterLive = true; in.st = 'O'; in.roomC = 2.3f; in.outC = -5.f; in.now = 1000;
        autoStep(c, in, t, o, false);
        expect(o.cmd == AC_ON, "early start at 2.3 C (frostOn 1.7 + lead)");
        AutoState u; in.now = 1000; autoStep(c, in, u, o, false);
        expect(o.cmd == AC_NONE, "nothing learned: no early start");
    }

    if (fails) return 1;
    puts("frost guard tests passed");
    return 0;
}
