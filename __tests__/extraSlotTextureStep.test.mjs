import fs from "node:fs";

const preview = fs.readFileSync("src/js/2D/preview3D.js", "utf8");
const caseManagement = fs.readFileSync("src/js/pages/caseManagement.js", "utf8");
const previewCss = fs.readFileSync("css/2Dannotation.css", "utf8");
const caseListCss = fs.readFileSync("css/case_list.css", "utf8");

const between = (source, start, end) => source.slice(source.indexOf(start), source.indexOf(end));

describe("Extra 3D PLY texture step", () => {
  describe("case list slots", () => {
    const upload = between(caseManagement, "async function uploadSlotStl", "function cancelSlotUpload");
    const pendingRow = between(caseManagement, "function buildSlotPendingRow", "function buildSlotUploadingRow");

    test("parks a PLY picked without its JPG instead of uploading it", () => {
      expect(upload).toContain("{ saveWithoutTexture = false } = {}");
      expect(upload).toContain("prepared.textureMissing && !saveWithoutTexture");
      expect(upload).toContain("slotPanel.pending.set(slot, { file: meshFile, textureName: prepared.textureName })");
      expect(upload).not.toContain("confirmModal(");
      // The pending row goes as soon as the slot's upload starts.
      expect(upload.indexOf("slotPanel.pending.delete(slot)"))
        .toBeLessThan(upload.indexOf("slotPanel.uploading.set(slot"));
    });

    test("asks to add the JPG or continue without colours", () => {
      expect(caseManagement).toContain(
        "else if (slotPanel.pending.has(slot)) list.appendChild(buildSlotPendingRow(slot));"
      );
      expect(pendingRow).toContain("`Undercut colours unavailable. Expected ${textureName}.`");
      expect(pendingRow).toContain('"Add texture JPG"');
      expect(pendingRow).toContain('pickFiles(".jpg,.jpeg", (images) => uploadSlotStl([file, ...images], slot)');
      expect(pendingRow).toContain('"Continue without colours"');
      expect(pendingRow).toContain("uploadSlotStl([file], slot, { saveWithoutTexture: true })");
      expect(caseListCss).toContain(".upload-slot-row.is-pending");
      // Side by side on the web, stacked on phones.
      expect(caseListCss).toMatch(
        /@media \(max-width: 640px\) \{\s*\.upload-slot-texture-actions \{ flex-direction: column; \}/
      );
    });

    test("drops a pending PLY when the slots are re-probed", () => {
      const refresh = between(caseManagement, "async function refreshSlotOccupancy", "function renderSlotList");
      expect(refresh).toContain("slotPanel.pending = new Map()");
    });
  });

  describe("2D page Extra 3D tab", () => {
    const upload = between(preview, "async function uploadExtraStl", "function cancelExtraStlUpload");
    const prompt = between(preview, "function buildUpload3dTexturePrompt", "function buildUpload3dSlotRow");
    const addLater = between(preview, "function pickTextureForSavedExtra", "function toggleExtraStlVisibility");

    test("offers the JPG on a PLY saved without colours, not only before it is saved", () => {
      expect(preview).toContain(
        "if (entry?.missingTextureName) row.appendChild(buildUpload3dTexturePrompt(slot, entry));"
      );
      expect(prompt).toContain("`Undercut colours unavailable. Expected ${entry.missingTextureName}.`");
      expect(previewCss).toMatch(/\.upload3d-texture-prompt \{\s*grid-column: 1 \/ -1;/);
      // Side by side on the web, stacked on phones.
      expect(previewCss).toMatch(
        /@media \(max-width: 720px\) \{\s*\.upload3d-texture-actions \{\s*flex-direction: column;/
      );
      expect(prompt).toContain('"Add texture JPG"');
      expect(prompt).toContain("pickTextureForSavedExtra(slot)");
      // "Continue without colours" only while the PLY is still unsaved.
      expect(prompt).toMatch(/if \(entry\.pendingFile\) \{\s*const skip/);
      expect(prompt).toContain("uploadExtraStl(entry.pendingFile, slot, { saveWithoutTexture: true })");
      expect(previewCss).toContain(".upload3d-texture-prompt");
    });

    test("bakes the saved PLY with the JPG and writes it back over its slot", () => {
      expect(addLater).toContain("new File([base64ToArrayBuffer(entry.data)]");
      expect(addLater).toContain("uploadExtraStl([ply, image], slot, { replace: true })");
      expect(upload).toContain("{ saveWithoutTexture = false, replace = false } = {}");
      expect(upload).toContain("preview3DState.occupiedSlots.has(targetSlot) && !replace");
      // A JPG that didn't colour it (declined name mismatch) leaves the saved file alone.
      expect(upload.indexOf("if (replace && !prepared.baked)"))
        .toBeLessThan(upload.indexOf("uploadWithProgress("));
    });
  });
});
