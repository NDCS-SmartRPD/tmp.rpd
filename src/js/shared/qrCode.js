// QR codes drawn in the browser by the vendored qrcodejs (a page-level script),
// so the link in them never reaches a third party.

// A canvas holding `text` as a QR code, or null when it can't be drawn. The white
// border is part of the image: scanners need it, and a saved PNG has no page around it.
export function createQrCanvas(text, size = 480) {
  const QRCode = window.QRCode;
  if (!text || typeof QRCode === 'undefined') return null;
  try {
    const holder = document.createElement('div');
    new QRCode(holder, { text, width: size, height: size, correctLevel: QRCode.CorrectLevel.M });
    const border = Math.round(size / 10);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size + border * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(holder.querySelector('canvas'), border, border);
    return canvas;
  } catch (err) {
    console.warn('[qrCode] could not draw the code', err);
    return null;
  }
}

export function downloadCanvas(canvas, filename) {
  const link = document.createElement('a');
  link.href = canvas.toDataURL('image/png');
  link.download = filename;
  link.click();
}
