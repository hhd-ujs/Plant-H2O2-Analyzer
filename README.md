<img src="public/icons/icon-192.png" width="64" height="64" align="right" alt="">

# Plant H₂O₂ Analyzer

v1.7.0 · Jiangsu University

This mobile web app estimates H₂O₂ concentration in plant samples from paired photos of a sensing hydrogel. It applies your calibration curve to the change in mean gray value (ΔGray). Images stay on your device.

## Run locally

Run these commands in the project folder with Node.js 22.18 or later and pnpm installed.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

Open the URL shown in the terminal. For mobile use, serve `dist/` over HTTPS.

## Analyze paired images

1. Open **•••**, choose **Mean Gray** and enter your settings under **Calibration**. Check the box and tap **Confirm this curve**, then **Done**.
2. Under **Blank**, import the photo taken before assembly. Tap **Auto circle**, verify the orange outline, then tap **Apply circle** and **Calculate Blank**.
3. Repeat under **Sample** with the same hydrogel after contact. Tap **Calculate Sample** to see ΔGray and the H₂O₂ concentration in µM.

[Measurement protocol, ROI selection and calibration](docs/measurement.md)
