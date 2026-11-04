import {
  baseColorArray,
  srgbToLinear,
  surveyColorArray,
} from "../src/viewer3d/vertexColors.js";
import fs from "node:fs";

const previewSource = fs.readFileSync("src/js/2D/preview3D.js", "utf8");

describe("viewer vertex colour management", () => {
  test("stores the canonical 3Shape neutral tan in linear colour space", () => {
    const expected = [208, 190, 141].map((value) => srgbToLinear(value / 255));
    const base = baseColorArray(1);
    const sentinel = surveyColorArray(1, new Float32Array([1, 1, 1, 1]).buffer);

    expect(Array.from(base)).toEqual(expected.map((value) => expect.closeTo(value, 6)));
    expect(Array.from(sentinel)).toEqual(expected.map((value) => expect.closeTo(value, 6)));
    expect(previewSource).toContain(
      "const DEFAULT_TOOTH_COLOR = [208 / 255, 190 / 255, 141 / 255].map(srgbToLinear)"
    );
  });
});
