# Fragment Lab

**Compare 3D CT segmentations before and after instance repair.** Rotate the volumes together, inspect the same slice across panels and check the proposed changes against an optional reference. Designed for fracture fragment research, error analysis and teaching.

[中文说明](README.zh-CN.md) · [Download the viewer](https://github.com/haobo724/FragmentLab/archive/refs/heads/main.zip)

![Synthetic demonstration showing two fragments labeled as one before repair, then separated in the proposed segmentation and reference.](preview.png)

## Try it offline

1. Download the ZIP, extract it and open `index.html` in a recent Chrome or Edge with WebGL 2 enabled. Keep the files together. No server, installation or internet connection is needed for the demo.
2. Select **False merge** (two fragments share an ID), **False split** (one fragment has two IDs) or **Core & contact** (hide Core to see the contact band).
3. Drag any panel to rotate all views. Scroll to zoom, or Shift-drag to pan. Switch to axial, coronal or sagittal slices and scroll to move through the same plane. Export the current comparison as a **2400 × 1350 PNG**.

The examples are generated mathematically in the browser. The "after" masks are illustrations. Fragment Lab visualizes supplied masks and does not run a segmentation or repair model. Colors encode numeric label IDs, so relabeled instances may change color. Inspect the geometry when IDs differ. The CT threshold changes only the 3D display.

## Compare your own volumes

Use Python 3.10+ and the local converter. From the extracted folder, run

```sh
python -m pip install -r requirements.txt
python prepare.py ct.nii.gz before.nii.gz after.nii.gz --reference gt.nii.gz -o comparison.flab
```

Omit `--reference gt.nii.gz` for two panels. Choose **Open local .flab** in the viewer. The output must be a new file. For large scans, crop all inputs to the same region first.

- Supply a scalar 3D CT in HU and integer masks (0 for background, 1–65535 for instances). NIfTI and MHA are supported via SimpleITK.
- Size, spacing, origin and direction must match. The converter reorders axes to LPS and rejects oblique grids. It does not silently resample. CT values are rounded and clipped to signed 16-bit integers.
- Each axis must be 2–1024 voxels, with at most 16,777,216 voxels total and 64 foreground IDs per panel. Start with a small crop. Large masks and many surfaces require more GPU memory.
- The supplied viewer reads local files in the browser. The converter drops filenames and header identifiers, but **the output contains image voxels and masks**. Keep it and derived screenshots private. This tool is not a medical de-identification service or a diagnostic device.

## How it works

The original Fragment Lab rendering module combines CT volume rendering and marching-cubes label surfaces in a shared, crop-relative physical coordinate system. Cameras and display settings are linked across all panels. Surface padding closes the mask at crop boundaries, so a flat cut can be a crop artifact. The slice display uses a fixed bone window (width 1800, level 400 HU).

The offline renderer includes [vtk.js](https://github.com/Kitware/vtk-js) 37.0.4 under its [BSD 3-Clause license](vendor/vtk-LICENSE.txt).
