// Home Screen launch images must match the screen's pixel dimensions.
// Render the same mark and background used by the first HTML frame.
import sharp from "sharp";
import { readFile, writeFile, mkdir } from "node:fs/promises";
const phones = [
  [320, 568, 2],
  [375, 667, 2],
  [414, 736, 3],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 2],
  [414, 896, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
  [420, 912, 3],
  [375, 812, 2],
  [360, 780, 3],
];
const background = "#101012";
const links = [];
const icon = (await readFile("public/icon.svg", "utf8")).replace(
  'width="512" height="512" fill=',
  'width="512" height="512" rx="120" fill=',
);
await mkdir("dist/launch", { recursive: true });
for (const [w, h, scale] of phones) {
  const input = await sharp(Buffer.from(icon))
    .resize(76 * scale)
    .png()
    .toBuffer();
  for (const orientation of ["portrait", "landscape"]) {
    const [width, height] =
      orientation === "portrait"
        ? [w * scale, h * scale]
        : [h * scale, w * scale];
    const path = "/launch/" + width + "x" + height + ".png";
    await sharp({ create: { width, height, channels: 3, background } })
      .composite([{ input, gravity: "centre" }])
      .png({ palette: false })
      .toFile("dist" + path);
    links.push(
      '<link rel="apple-touch-startup-image" href="' +
        path +
        '" media="(device-width: ' +
        w +
        "px) and (device-height: " +
        h +
        "px) and (-webkit-device-pixel-ratio: " +
        scale +
        ") and (orientation: " +
        orientation +
        ')">',
    );
  }
}
const html = await readFile("dist/index.html", "utf8");
await writeFile(
  "dist/index.html",
  html.replace("</head>", links.join("\n") + "\n</head>"),
);
