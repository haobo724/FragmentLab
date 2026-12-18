# Fragment Lab · Medical volume and surface rendering with vtk.js

Explore how **vtk.js** renders CT intensities and segmentation masks in a browser. Rotate one synthetic femur in four synchronized views. All four use the same camera, voxel spacing and orientation.

[中文说明](README.zh-CN.md) · [Download the viewer](https://github.com/haobo724/FragmentLab/archive/refs/heads/main.zip)

![Four synchronized vtk.js renders of a synthetic femur. From left to right, CT volume, three label surfaces, one fragment over CT and a translucent shell revealing the interior.](preview.png)

| View | What vtk.js renders |
| --- | --- |
| CT volume | A volume mapper samples the intensity field. Color and opacity transfer functions reveal the dense outer rim and fracture planes. |
| Label surfaces | Marching Cubes extracts one surface per label. Phong shading reveals the shape of the three fragments. |
| Hybrid overlay | A gold mesh highlights one wedge-shaped fragment within the CT volume. Adjust the CT intensity to see where it meets the surrounding bone. |
| Translucent shell | A low-opacity blue surface exposes a separate gold interior mask. Both are generated from the same analytic phantom. |

The [rendering module](vtk_view.js) links camera position, focal point, orientation and zoom across viewports. [Volume preparation](volumes.js) generates the phantom and extracts meshes in millimeters. The gallery is a direct capture from the viewer.

## Try it offline

1. Download the ZIP, extract it and open `index.html` in a recent Chrome or Edge with WebGL 2 enabled. Keep the files together. No server, installation or internet connection is needed for the demo.
2. The **Rendering gallery** opens first. Drag to rotate, scroll to zoom or Shift-drag to pan. Try **Bone ivory** for a neutral surface material. Toggle **Soft lighting** to compare averaged and original vertex normals. This only changes shading. Mesh coordinates and masks stay fixed.
3. For segmentation research, choose **False merge**, **False split** or **Core & contact**. In these examples and local comparisons, switch to axial, coronal or sagittal slices and scroll through the same plane. Export any comparison as a **2400 × 1350 PNG**.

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
