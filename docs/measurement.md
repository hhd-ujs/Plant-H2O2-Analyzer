# Hydrogel measurement and calibration

[Plant H₂O₂ Analyzer](../README.md) · v1.7.0

## Image pair

Photograph the same sensing hydrogel twice. Take the **Blank** photo before assembly. After the specified contact time, detach the hydrogel and photograph it separately for **Sample**. Keep the entire edge visible in both images. Use the same camera, distance, exposure, lighting and background.

## Measurement circle

Use **Auto circle** on each image independently. The orange circle should follow the hydrogel edge. If it follows a shadow, review the other candidates or use **Tap center to locate**. Adjust the center and outer radius *R* before tapping **Apply circle**.

The green measurement circle shares the same center and has radius **0.90R**, covering 81% of the fitted disk. The app applies this reduction once. If you draw the measurement circle manually, use 0.90 times the full outer radius.

## Calibration

Open **•••** and select **Mean Gray**, then **Calibration**. Give the curve a name and enter the slope, intercept, concentration limits and detection time. Time the reaction separately. The app uses a previously fitted curve.

The settings below correspond to the tomato leaf assay (Figure 4a). The camera was 30 cm from the hydrogel, and the microneedles contacted the standard solution, leaf extract or attached leaf for 9 min.

| Calibration field | Value |
| --- | ---: |
| Slope *a* | 40.5007 |
| Intercept *b* | 2.7235 |
| Minimum concentration | 2 µM |
| Maximum concentration | 200 µM |
| Detection time | 9 min |

Use a calibration validated for your assay and imaging conditions. Check the confirmation box and tap **Confirm this curve**. **Save calibration parameters** stores the curve in the current browser for reuse.

## Reading the result

For boundary detection, the app limits the longer side of a working copy to 480 pixels. For measurement, it reads the original image at full resolution. Every pixel whose center is inside or on the green circle contributes equally, including any unusually light or dark pixels. Transparent pixels are composited onto white.

For each image, the app averages the pixel values calculated from the 8-bit sRGB channels. It uses the unrounded means to calculate ΔGray and concentration.

```text
Gray   = 0.299 R + 0.587 G + 0.114 B
ΔGray  = mean Gray (Blank) − mean Gray (Sample)
ΔGray  = a × log10(C / µM) + b
C / µM = 10^((ΔGray − b) / a)
```

The app flags concentrations outside the calibration range as extrapolations. **Mean RGB** reports channel averages only.

<details>
<summary>How Auto circle finds the boundary</summary>

1. A 3 × 3 mean filter smooths each RGB channel. The algorithm retains the strongest Sobel gradient at each pixel. Thresholding and nonmaximum suppression leave at most 22,000 edge points.
2. Edge points vote for centers along both gradient directions. The voting grid has a 2-pixel spacing and trial radii increase in 3-pixel steps.
3. For each candidate, the algorithm searches 72 radial directions at 5° intervals and refines the circle with up to two rounds of least-squares fitting.
4. Candidates need at least 65% angular support and a root-mean-square radial deviation of at most 16% of the radius. The algorithm ranks them by support, deviation and edge contrast, then maps up to five candidates back to the original image for review.

</details>

## Implementation

- [Circle detection](../src/auto-roi.ts) and [measurement radius](../src/fixed-radius.ts)
- [Pixel selection](../src/circle-geometry.ts) and [grayscale calculation](../src/gray-math.ts)
- [Concentration and range checks](../src/quantification.ts)
