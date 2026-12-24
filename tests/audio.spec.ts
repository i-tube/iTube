import { test, expect } from "@playwright/test";
import { audioController, type AudioMenu } from "../src/audio";
import type Hls from "hls.js";

test("hls.js follows original metadata and retains an override through an audio group reorder", () => {
  const hls = {
    audioTrack: 0,
    audioTracks: [
      { name: "German", lang: "de" },
      { name: "English", lang: "en-US" },
    ],
  };
  let menu: AudioMenu | undefined;
  const tracks = audioController(
    { current: null },
    (value) => {
      menu = value;
    },
    "en",
  );
  const update = () => tracks.hls(hls as unknown as Hls);
  update();
  expect(hls.audioTrack).toBe(1);
  expect(menu?.labels[1]).toBe("English (original)");
  menu?.choose(0);
  expect(hls.audioTrack).toBe(0);
  hls.audioTracks.reverse();
  update();
  expect(hls.audioTrack).toBe(1);
});
test("leave ambiguous or unknown original audio on the current track", () => {
  const hls = {
    audioTrack: 0,
    audioTracks: [
      { name: "German", lang: "de" },
      { name: "English", lang: "en-US" },
      { name: "English", lang: "en-GB" },
    ],
  };
  for (const language of ["en", undefined]) {
    audioController({ current: null }, () => {}, language).hls(
      hls as unknown as Hls,
    );
    expect(hls.audioTrack).toBe(0);
  }
});

import { qualityOptions } from "../src/quality";
test("quality resets caps and uses the selected HLS resolution", () => {
  const hls = {
    levels: [144, 360, 480, 720, 1080].map((height) => ({ height })),
  } as Hls;
  const options = qualityOptions(hls);
  options.select("save");
  expect(hls.autoLevelCapping).toBe(2);
  options.select("high");
  expect(hls.nextLevel).toBe(4);
  options.select("720");
  expect(hls.nextLevel).toBe(3);
  options.select("auto");
  expect(hls.autoLevelCapping).toBe(-1);
  expect(hls.nextLevel).toBe(-1);
});
test("release 132 selects Originalton ahead of a default dub", () => {
  const hls = {
    audioTrack: 0,
    audioTracks: [
      { name: "English dubbed", lang: "en" },
      { name: "Deutsch (Originalton)", lang: "de" },
    ],
  };
  audioController({ current: null }, () => {}).hls(hls as unknown as Hls);
  expect(hls.audioTrack).toBe(1);
});
