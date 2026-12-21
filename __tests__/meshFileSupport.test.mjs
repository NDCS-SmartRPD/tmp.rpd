import fs from "node:fs";
import {
  isAppleTouchDevice,
  isSupportedMeshFile,
  meshFileKind,
  meshPickerAccept,
  normalizeJawMeshFile,
} from "../src/viewer3d/meshFileSupport.js";

const IPHONE = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  maxTouchPoints: 5,
};
const IPHONE_CHROME = {
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1",
  maxTouchPoints: 5,
};
// iPadOS 13+ asks for the desktop site: a Mac user agent, told apart only by touch.
const IPAD_DESKTOP_UA = {
  userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15",
  maxTouchPoints: 5,
};
const MAC = { ...IPAD_DESKTOP_UA, maxTouchPoints: 0 };
const ANDROID = {
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
  maxTouchPoints: 5,
};
const WINDOWS = {
  userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
  maxTouchPoints: 0,
};

describe("mesh file picker filter on iOS", () => {
  test.each([
    ["iPhone Safari", IPHONE, true],
    ["iPhone Chrome", IPHONE_CHROME, true],
    ["iPad (desktop-class UA)", IPAD_DESKTOP_UA, true],
    ["Mac", MAC, false],
    ["Android", ANDROID, false],
    ["Windows", WINDOWS, false],
  ])("detects %s", (_name, nav, expected) => {
    expect(isAppleTouchDevice(nav)).toBe(expected);
  });

  test.each([IPHONE, IPAD_DESKTOP_UA])(
    "drops a mesh filter on iOS, where the mixed jaw-slot list greys out every mesh",
    (nav) => {
      expect(meshPickerAccept(".stl,.ply,.jpg,.jpeg", nav)).toBe("");
      expect(meshPickerAccept(".stl,.ply", nav)).toBe("");
      expect(meshPickerAccept(".STL", nav)).toBe("");
    }
  );

  test("keeps an image-only filter on iOS (the PLY texture picker)", () => {
    expect(meshPickerAccept(".jpg,.jpeg", IPHONE)).toBe(".jpg,.jpeg");
    expect(meshPickerAccept("image/*", IPHONE)).toBe("image/*");
  });

  test.each([MAC, ANDROID, WINDOWS])("keeps the filter off iOS", (nav) => {
    expect(meshPickerAccept(".stl,.ply,.jpg,.jpeg", nav)).toBe(".stl,.ply,.jpg,.jpeg");
    expect(meshPickerAccept(".stl,.ply", nav)).toBe(".stl,.ply");
  });

  test("tolerates a missing navigator", () => {
    expect(isAppleTouchDevice(undefined)).toBe(false);
    expect(meshPickerAccept(".stl,.ply", null)).toBe(".stl,.ply");
  });

  test("both Extra 3D slot pickers go through it", () => {
    const preview = fs.readFileSync("src/js/2D/preview3D.js", "utf8");
    const caseManagement = fs.readFileSync("src/js/pages/caseManagement.js", "utf8");
    expect(preview).toContain("input.accept = meshPickerAccept(accept);");
    const slotPicker = caseManagement.slice(
      caseManagement.indexOf("function pickAndUploadSlotStl"),
      caseManagement.indexOf("function slotBusyReason")
    );
    expect(slotPicker).toContain("meshPickerAccept(");
  });
});

describe("extra-slot mesh file support", () => {
  test.each([
    ["upper.stl", "stl"],
    ["upper.STL", "stl"],
    ["surveyed jaw.ply", "ply"],
    ["surveyed jaw.PLY", "ply"],
  ])("accepts %s", (filename, kind) => {
    expect(isSupportedMeshFile(filename)).toBe(true);
    expect(meshFileKind(filename)).toBe(kind);
  });

  test.each(["jaw.obj", "jaw.off", "jaw.ply.exe", ""])("rejects %s", (filename) => {
    expect(isSupportedMeshFile(filename)).toBe(false);
    expect(meshFileKind(filename)).toBe(null);
  });

  test("converts a PLY jaw into the binary STL contract used by the DLL", async () => {
    const position = {
      count: 3,
      getX: (i) => [0, 1, 0][i],
      getY: (i) => [0, 0, 1][i],
      getZ: () => 0,
    };
    const geometry = {
      attributes: { position },
      index: null,
      dispose: jest.fn(),
    };
    class FakePlyLoader {
      parse() { return geometry; }
    }
    const source = new File(["ply-data"], "upper.PLY");

    const result = await normalizeJawMeshFile(source, FakePlyLoader);

    expect(result.name).toBe("upper.stl");
    expect(result.size).toBe(134);
    const bytes = await result.arrayBuffer();
    expect(new DataView(bytes).getUint32(80, true)).toBe(1);
    expect(geometry.dispose).toHaveBeenCalled();
  });
});
