import * as THREE from "three";
import {
  applyTextureToGeometry,
  canonical3ShapeCompanion,
  classifyPlyHeatmap,
  geometryToBinaryPly,
  prepareMeshUpload,
} from "../src/viewer3d/plyTextureBake.js";

describe("applyTextureToGeometry", () => {
  test("writes compact binary PLY output instead of per-vertex text", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
    ], 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute([
      1, 0, 0, 0, 1, 0, 0, 0, 1,
    ], 3));

    const output = geometryToBinaryPly(geometry);
    const marker = new TextEncoder().encode("end_header\n");
    const headerEnd = output.findIndex((_, index) =>
      marker.every((byte, offset) => output[index + offset] === byte)
    ) + marker.length;
    const header = new TextDecoder().decode(output.subarray(0, headerEnd));

    expect(header).toContain("format binary_little_endian 1.0");
    expect(output.length).toBe(headerEnd + 3 * 15 + 13);
    const body = new DataView(output.buffer, output.byteOffset + headerEnd);
    expect(body.getFloat32(15, true)).toBe(1);
    expect(Array.from(output.subarray(headerEnd + 12, headerEnd + 15))).toEqual([255, 0, 0]);
    expect(body.getUint8(45)).toBe(3);
    expect([body.getInt32(46, true), body.getInt32(50, true), body.getInt32(54, true)])
      .toEqual([0, 1, 2]);
  });

  test("samples flipped face UVs into linear vertex colours", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([
      0, 0, 0, 1, 0, 0, 0, 1, 0,
    ], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
      0, 1, 1, 1, 0, 0,
    ], 2));

    applyTextureToGeometry(geometry, new Uint8ClampedArray([
      255, 0, 0, 255, 0, 255, 0, 255,
      0, 0, 255, 255, 255, 255, 255, 255,
    ]), 2, 2);

    const color = geometry.getAttribute("color");
    expect(Array.from(color.array)).toEqual([
      1, 0, 0,
      0, 1, 0,
      0, 0, 1,
    ]);
  });

  test("rejects a PLY geometry without per-corner texture coordinates", () => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
    expect(() => applyTextureToGeometry(geometry, new Uint8ClampedArray(4), 1, 1))
      .toThrow("texture coordinates");
  });

  test("rejects missing geometry and colour attributes without null dereferences", () => {
    expect(() => geometryToBinaryPly(null)).toThrow("position and colour");
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0], 3));
    expect(() => geometryToBinaryPly(geometry)).toThrow("position and colour");
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0], 2));
    expect(() => applyTextureToGeometry(geometry, null, 0, 0)).toThrow("could not be decoded");
  });

  test("ignores null file selections safely", async () => {
    await expect(prepareMeshUpload([null], null)).resolves.toEqual({
      file: null,
      baked: false,
      textureMissing: false,
    });
  });

  test("preserves canonical 3Shape PLY bytes and supplies its companion palette", async () => {
    const ply = [
      "ply", "format ascii 1.0", "comment TextureFile scan.jpg", "comment provider 3Shape",
      "element vertex 3", "property float x", "property float y", "property float z",
      "element face 1", "property list uchar int vertex_indices",
      "property list uchar float texcoord", "end_header",
      "0 0 0", "1 0 0", "0 1 0", "3 0 1 2 6 0 1 1 1 0 0", "",
    ].join("\n");
    const bytes = new TextEncoder().encode(ply);
    const plyFile = { name: "scan.ply", arrayBuffer: async () => bytes.buffer };
    global.createImageBitmap = jest.fn(async () => ({ width: 1, height: 1, close() {} }));
    const context = {
      drawImage() {},
      getImageData: () => ({ data: new Uint8ClampedArray([255, 210, 0, 255]) }),
    };
    global.document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => context }),
    };
    global.File = class {
      constructor(parts, name, options) {
        this.parts = parts;
        this.name = name;
        this.type = options.type;
      }
    };

    class FakePlyLoader {
      parse() {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute([
          0, 0, 0, 1, 0, 0, 0, 1, 0,
        ], 3));
        geometry.setAttribute("uv", new THREE.Float32BufferAttribute([
          0, 1, 0, 0.5, 0, 0,
        ], 2));
        return geometry;
      }
    }
    const result = await prepareMeshUpload([plyFile], FakePlyLoader);

    expect(result).toMatchObject({
      file: plyFile,
      baked: false,
      format: "canonical-3shape",
      warning: "",
    });
    const companion = canonical3ShapeCompanion(bytes, new FakePlyLoader().parse());
    expect(companion?.name).toBe("scan.jpg");
    expect(companion?.bytes).toBeInstanceOf(Uint8Array);
    expect(companion.bytes.subarray(0, 2)).toEqual(new Uint8Array([0xff, 0xd8]));
    const image = { name: "renamed.jpg", type: "image/jpeg" };
    const confirmTexture = jest.fn(() => false);
    const options = { preferSuppliedTexture: true, confirmTexture };
    const declined = await prepareMeshUpload([plyFile, image], FakePlyLoader, options);
    expect(declined.file).toBe(plyFile);
    expect(confirmTexture).toHaveBeenCalledWith("scan.jpg", "renamed.jpg");
    confirmTexture.mockReturnValue(true);
    const accepted = await prepareMeshUpload([plyFile, image], FakePlyLoader, options);
    expect(accepted.baked).toBe(true);
    expect(createImageBitmap).toHaveBeenCalledWith(image);
  });

  test("requires the provider, texture reference and one-dimensional UV layout", () => {
    const canonicalHeader = new TextEncoder().encode([
      "ply", "format ascii 1.0", "comment TextureFile scan.jpg", "comment provider 3Shape",
      "element vertex 3", "property float x", "property float y", "property float z",
      "element face 1", "property list uchar int vertex_indices",
      "property list uchar float texcoord", "end_header", "",
    ].join("\n"));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0.5, 0, 0.25, 0, -1], 2));
    expect(classifyPlyHeatmap(canonicalHeader, geometry)).toBe("canonical-3shape");

    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0.1, 0.5, 0, 0.25, 0, -1], 2));
    expect(classifyPlyHeatmap(canonicalHeader, geometry)).toBe("noncanonical-textured");

    const olderHeader = new TextEncoder().encode(
      new TextDecoder().decode(canonicalHeader)
        .replace("ascii", "binary_little_endian")
        .replace("scan.jpg", "1.jpg")
        .replace("comment provider 3Shape\n", "")
    );
    expect(classifyPlyHeatmap(olderHeader, geometry)).toBe("noncanonical-textured");
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([1 / 7, 0.5, 0, 0.25, 0, -1], 2));
    expect(classifyPlyHeatmap(olderHeader, geometry)).toBe("canonical-3shape");
    expect(canonical3ShapeCompanion(olderHeader, geometry).name).toBe("1.jpg");

    const exocadHeader = new TextEncoder().encode(
      new TextDecoder().decode(olderHeader).replace(
        "comment TextureFile 1.jpg",
        "comment TextureFile Upper Jaw.jpg\ncomment provider exocad GmbH 2019 - "
      )
    );
    expect(classifyPlyHeatmap(exocadHeader, geometry)).toBe("noncanonical-textured");
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0.5, 0, 0.25, 0, -1], 2));
    expect(canonical3ShapeCompanion(exocadHeader, geometry).name).toBe("Upper Jaw.jpg");
    expect(canonical3ShapeCompanion(olderHeader, geometry).name).toBe("1.jpg");
    const unknownProviderHeader = new TextEncoder().encode(
      new TextDecoder().decode(olderHeader).replace("comment TextureFile", "comment provider Unknown\ncomment TextureFile")
    );
    expect(classifyPlyHeatmap(unknownProviderHeader, geometry)).toBe("noncanonical-textured");
    const newerExocadHeader = new TextEncoder().encode(
      new TextDecoder().decode(exocadHeader).replace("exocad GmbH 2019 - ", "EXOCAD GmbH 2025")
    );
    expect(canonical3ShapeCompanion(newerExocadHeader, geometry).name).toBe("Upper Jaw.jpg");
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
    expect(classifyPlyHeatmap(canonicalHeader, geometry)).toBe("legacy-rgb");
  });

  test("accepts a plain 3Shape framework without looking for a texture", async () => {
    const bytes = new TextEncoder().encode("ply\ncomment provider 3Shape\nend_header\n");
    const file = { name: "framework.ply", arrayBuffer: async () => bytes.buffer };
    class PlainPlyLoader {
      parse() { return new THREE.BufferGeometry(); }
    }
    await expect(prepareMeshUpload([file], PlainPlyLoader)).resolves.toMatchObject({
      file, textureMissing: false, baked: false, format: "plain",
    });
  });

  test("accepts a framework PLY whose referenced JPEG is absent", async () => {
    const bytes = new TextEncoder().encode("ply\ncomment TextureFile missing.jpg\nend_header\n");
    const file = { name: "framework.ply", arrayBuffer: async () => bytes.buffer };
    class FrameworkPlyLoader {
      parse() { return new THREE.BufferGeometry(); }
    }
    await expect(prepareMeshUpload([file], FrameworkPlyLoader)).resolves.toMatchObject({
      textureMissing: true,
    });
    await expect(prepareMeshUpload([file], FrameworkPlyLoader, { ignoreTexture: true })).resolves.toEqual({
      file, textureMissing: false, baked: false,
    });
  });
});
