async function runPdfOcr(pdf, onProgress) {
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: 'worker.min.js',
    corePath: 'tesseract-core-simd.wasm.js'
  });

  const ocrRows = [];
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  try {
    for (let i = 1; i <= pdf.numPages; i++) {
      onProgress('Running local OCR on page ' + i + ' of ' + pdf.numPages + '...');
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 2.0 });
      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: ctx, viewport: viewport }).promise;
      const result = await worker.recognize(canvas);

      result.data.lines.forEach(line => {
        const text = line.text.trim();
        if (!text) return;
        const cells = text.split(/\s{2,}/).map(s => s.trim()).filter(Boolean);
        ocrRows.push(cells.length > 1 ? cells : [text]);
      });
      page.cleanup();
    }
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await worker.terminate();
  }

  return ocrRows;
}
