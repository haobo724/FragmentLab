"""Convert co-registered scalar CT and label volumes to a local Fragment Lab file."""
import argparse
import struct
from pathlib import Path

import numpy as np
import SimpleITK as sitk


def read_volume(path):
    image = sitk.ReadImage(str(path))
    if image.GetDimension() != 3 or image.GetNumberOfComponentsPerPixel() != 1:
        raise ValueError("Expected a 3D scalar volume.")
    return image


def check_grid(image, ct):
    if image.GetSize() != ct.GetSize() or not all(
        np.allclose(a, b, atol=1e-5, rtol=0)
        for a, b in [(image.GetSpacing(), ct.GetSpacing()),
                     (image.GetOrigin(), ct.GetOrigin()),
                     (image.GetDirection(), ct.GetDirection())]
    ):
        raise ValueError("Input grids differ. Align the volumes before conversion.")


def convert(ct_path, labels, output):
    ct = read_volume(ct_path)
    images = [read_volume(p) for p in labels]
    for label in images:
        check_grid(label, ct)
    oriented = [sitk.DICOMOrient(x, "LPS") for x in [ct, *images]]
    ref = oriented[0]
    if not np.allclose(ref.GetDirection(), np.eye(3).ravel(), atol=1e-5, rtol=0):
        raise ValueError("Oblique grid. Resample all inputs onto a common axis-aligned grid first.")
    size = ref.GetSize()
    if min(size) < 2 or max(size) > 1024 or np.prod(size) > 16777216:
        raise ValueError("Use a smaller shared crop (2–1024 per axis, up to 16 Mi voxels).")
    arrays = [sitk.GetArrayViewFromImage(x) for x in oriented]
    if not all(np.isfinite(a).all() for a in arrays):
        raise ValueError("Volumes must contain finite values.")
    for a in arrays[1:]:
        if a.min() < 0 or a.max() > 65535 or not np.array_equal(a, np.floor(a)):
            raise ValueError("Labels must be integers from 0 to 65535.")
        if np.count_nonzero(np.unique(a)) > 64:
            raise ValueError("Use a crop with at most 64 foreground IDs per panel.")
    if output.suffix.lower() != ".flab":
        raise ValueError("Output must end in .flab")
    # Fixed header, then x-fastest CT and masks. No filenames or patient metadata.
    with output.open("xb") as f:
        f.write(struct.pack("<4s3I3fI", b"FLB1", *size, *ref.GetSpacing(), len(labels)))
        np.clip(np.rint(arrays[0]), -32768, 32767).astype("<i2").tofile(f)
        for a in arrays[1:]:
            a.astype("<u2").tofile(f)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ct", type=Path)
    parser.add_argument("before", type=Path)
    parser.add_argument("after", type=Path)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("-o", "--output", required=True, type=Path)
    args = parser.parse_args()
    masks = [args.before, args.after]
    if args.reference:
        masks.append(args.reference)
    convert(args.ct, masks, args.output)
